// Rider road reports for Adventure moto (ADV), all of Canada (alex 2026-12-07, ADV upgrade 4): a locked gate, a washout,
// snow on the road or trees down, posted by a rider on a road they tapped. Each report is dated, says "reported by riders,
// may be out of date", fades as it gets older and stops showing after its kind's number of days (DAYS below).
// They show three ways, all from moto.js: pins on the map (the flat map, the web 3D map and the phone's native 3D map,
// through the Moto stops), a section on a tapped road's card (with the form to post one), and Plan a route's closure
// check (closuresOf / closuresHtml): with Today's road conditions on, the route goes around a washout, a locked gate or
// snow reported in the last 7 days, shown as "Reported on this route", never as "Closed" (alex 2026-12-08); older ones
// and trees down are listed only.
// Stored in the Supabase table road_reports (supabase/road-reports.sql). Reading needs no account; posting needs the
// optional sign-in (account.js), the same as trail reports (reports.js). ⚑ Report and Hide this rider come from
// moderation.js (kind "road"). With no signal: the last reports read are kept on this phone, and a report made there
// waits on the phone and posts when the phone is back online.
(() => {
  "use strict";
  if (window.tfRoadReports) return;
  const acct = window.tfAccount;
  const DAY = 86400000;
  // How long each kind shows: snow melts or falls again within days, a gate or a washout often stays for weeks.
  // sets: where a kind is offered and shown. "road" is Adventure moto (its map, road cards and Plan a route); "ski" is
  // Skiing's trailhead notes (alex 2026-12-10, Outmap comparison: "Trailhead notes only"), on a trailhead parking card.
  // The skiers' kinds stay in Skiing and the riders' on the road: a rider's report never shows as a skier's note, and a
  // skier's note never sends a planned ride around a spot. Facts seen on a day, dated, never advice.
  const KINDS = {
    gate: { icon: "🔒", label: "Locked gate", days: 30, sets: ["road"] },
    washout: { icon: "💧", label: "Washout", days: 30, sets: ["road"] },
    snow: { icon: "❄", label: "Snow on the road", days: 7, sets: ["road"] },
    trees: { icon: "🌲", label: "Trees down", days: 21, sets: ["road"] },
    lot_plowed: { icon: "🛻", label: "Parking lot plowed", days: 3, sets: ["ski"] },
    lot_full: { icon: "🚗", label: "Parking lot full", days: 1, sets: ["ski"] },
    skin_track: { icon: "⛷", label: "Skin track from here", days: 5, sets: ["ski"] },
    // "hazard" is Skiing's This spot (alex 2026-12-16: "can we report a crevasse from the app?" yes, and "same for
    // avalanches"): a crevasse or an avalanche a skier or a rider saw at that spot. Never a rating or an all-clear: a spot
    // with no report says most are never reported. Crevasse ones are pins with the glacier layer's (glaciers.js).
    crevasse: { icon: "🕳", label: "Crevasse seen", days: 30, sets: ["hazard"] },
    avalanche: { icon: "🏔", label: "Avalanche seen", days: 7, sets: ["hazard"] },
  };
  const inSet = (r, set) => { const k = KINDS[r.kind]; return !!k && k.sets.includes(set || "road"); };
  // A Skiing card's words (the road card's are the defaults).
  const TEXT = {
    road: { h: "Rider road reports", seen: "Seen something on this road?", none: "No rider reports within 300 m in the last few weeks.", in: "Sign in to report this road", group: "Report this road", by: "Reported by riders",
      loading: "Loading rider reports…", fail: "Couldn't load rider reports right now (no signal or no answer).", read: "(reading reports needs no account)", undo: "Remove my report",
      one: "1 report", many: "reports", err: "Couldn't post the report. Try again in a moment.", full: "Couldn't post it: too many reports today from this account." },
    ski: { h: "Trailhead notes from skiers", seen: "Seen something here today?", none: "No notes from skiers here in the last few weeks.", in: "Sign in to add a note", group: "Add a trailhead note", by: "Noted by skiers",
      loading: "Loading trailhead notes…", fail: "Couldn't load trailhead notes right now (no signal or no answer).", read: "(reading notes needs no account)", undo: "Remove my note",
      one: "1 note", many: "notes", err: "Couldn't post the note. Try again in a moment.", full: "Couldn't post it: too many notes today from this account." },
    hazard: { h: "Crevasses and avalanches reported in Trail Finder", seen: "Saw a crevasse or an avalanche here?", none: "None reported here in the app. Most crevasses and avalanches are never reported.", in: "Sign in to report one", group: "Report what you saw", by: "Reported by Trail Finder users",
      loading: "Loading reports…", fail: "Couldn't load reports right now (no signal or no answer).", read: "(reading reports needs no account)", undo: "Remove my report",
      one: "1 report", many: "reports", err: "Couldn't post the report. Try again in a moment.", full: "Couldn't post it: too many reports today from this account." },
  };
  const NEAR_HAZ_M = 2000;
  // Avalanche Canada's own form (the Mountain Information Network): we never post for anyone, the person sends it there
  // (alex 2026-12-16: "yes add that").
  const MIN_FORM = () => `https://avalanche.ca/${window.tfLang && window.tfLang.lang === "fr" ? "fr/" : ""}mountain-information-network/submit`;
  const minLink = (t) => `<a href="${MIN_FORM()}" target="_blank" rel="noopener"><span>${esc(t)}</span></a>`;
  const UNDO_MS = 10 * 60000, AVOIDS = new Set(["gate", "washout", "snow"]);   // "Remove my report" for 10 minutes; the kinds Plan a route goes around for 7 days
  const MAX_DAYS = 30, NEAR_M = 300, NEAR_SKI_M = 400, TTL = 5 * 60000, KEEP = "tf:roadReps", QKEY = "tf:roadRepQueue";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const kindOf = (k) => KINDS[k] || null;
  const ageDays = (r) => (Date.now() - Date.parse(r.created_at)) / DAY;
  // Still shown, and how strongly: 1 when new, down to 0.35 on its last day.
  const alive = (r) => { const k = kindOf(r.kind), a = ageDays(r); return k && a >= -0.1 && a < k.days; };
  const fade = (r) => { const k = kindOf(r.kind); return k ? Math.max(0.35, 1 - (0.65 * Math.max(0, ageDays(r))) / k.days) : 0; };
  // Calendar days on this phone, not 24 h steps: last evening's report read "today" (ADV bug hunt T10, 2026-12-11).
  const agoText = (r) => { const a = new Date(r.created_at), n = new Date(); const d = Math.max(0, Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(a.getFullYear(), a.getMonth(), a.getDate())) / DAY)); return d < 1 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };
  // How far a report is from the spot on the card ("350 m away"), in the units picked.
  const awayText = (m) => { const r = m < 1000 ? Math.round(m / 50) * 50 : m; const d = window.tfUnits && window.tfUnits.dist ? window.tfUnits.dist(r) : r < 1000 ? `${r} m` : `${(r / 1000).toFixed(1)} km`; return r < 50 ? "at this spot" : `${d} away`; };
  const dateText = (r) => new Date(r.created_at).toLocaleDateString(window.tfLang && window.tfLang.lang === "fr" ? "fr-CA" : undefined, { month: "short", day: "numeric" });
  // One line for a route's closure list and the native map's pin name.
  const label = (r) => `Rider report: ${kindOf(r.kind).label}, ${agoText(r)} (${dateText(r)})${r.road_name ? `, ${String(r.road_name).slice(0, 60)}` : ""}. Reported by riders, may be out of date`;
  const mPer = (lat) => [111320, 111320 * Math.cos((lat * Math.PI) / 180)];
  const metres = (a, b) => { const [y, x] = mPer(a[0]); return Math.hypot((a[0] - b[0]) * y, (a[1] - b[1]) * x); };

  // ---------- reading ----------
  // Whole-degree boxes, read once every 5 minutes. Each box has its own state: "" (not read yet), "ok", "part" (more
  // reports than one read brings: the newest LIMIT), "fail" (no signal or no answer). missing: the table isn't set up
  // yet, so nothing shows and no error is said.
  let missing = false;
  const LIMIT = 1000;
  const boxes = new Map();   // "s,w,n,e" -> { at, rows, p, state }
  let kept = (() => { try { const v = JSON.parse(localStorage.getItem(KEEP) || "[]"); return Array.isArray(v) ? v.filter(alive) : []; } catch { return []; } })();
  const byId = new Map(kept.map((r) => [r.id, r]));
  const saveKept = () => { try { localStorage.setItem(KEEP, JSON.stringify([...byId.values()].filter(alive).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, 400))); } catch {} };
  const listeners = new Set();
  const changed = () => listeners.forEach((f) => { try { f(); } catch {} });
  const boxKey = (s, w, n, e) => [Math.floor(s), Math.floor(w), Math.ceil(n), Math.ceil(e)];
  async function read(s, w, n, e) {
    if (!acct || !acct.enabled) { missing = true; return []; }
    const since = new Date(Date.now() - MAX_DAYS * DAY).toISOString();
    const q = `select=id,user_id,kind,lat,lon,road_name,note,created_at&created_at=gte.${encodeURIComponent(since)}&lat=gte.${s}&lat=lte.${n}&lon=gte.${w}&lon=lte.${e}&order=created_at.desc&limit=${LIMIT}`;
    // Signed in: the rider's own token, so their own reports show even after others flagged them.
    let tok = acct.key;
    try { if (acct.client && acct.user) { const { data } = await acct.client.auth.getSession(); if (data && data.session) tok = data.session.access_token; } } catch {}
    const res = await fetch(`${acct.url}/rest/v1/road_reports?${q}`, { headers: { apikey: acct.key, Authorization: `Bearer ${tok}` }, signal: AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined });
    if (!res.ok) {
      // No such table yet (PGRST205, or 404): the reports wait for supabase/road-reports.sql, quietly.
      const body = await res.text().catch(() => "");
      if (res.status === 404 || /PGRST205|road_reports/.test(body) && /schema cache|does not exist/.test(body)) { missing = true; return []; }
      throw new Error(`HTTP ${res.status}`);
    }
    const rows = await res.json();
    missing = false;
    return Array.isArray(rows) ? rows : [];
  }
  // Reports in a box (L.LatLngBounds-like or [s, w, n, e]): fresh from the server, or what this phone kept.
  // A box in whole degrees, and its key in boxes.
  function boxOf(b) {
    const [s, w, n, e] = Array.isArray(b) ? boxKey(...b) : boxKey(b.getSouth(), b.getWest(), b.getNorth(), b.getEast());
    return { s, w, n, e, key: `${s},${w},${n},${e}` };
  }
  function load(b, force) {
    const { s, w, n, e, key } = boxOf(b), have = boxes.get(key);
    if (have && !force && (have.p || Date.now() - have.at < TTL)) return have.p || Promise.resolve(have.rows);
    const box = { at: Date.now(), rows: inBox([s, w, n, e]), p: null, state: have && have.state !== "fail" ? have.state : "" };   // asked again after a failed read: not failed until it answers
    boxes.set(key, box);
    box.p = read(s, w, n, e).then((rows) => {
      box.p = null; box.at = Date.now();
      // The server's list replaces what was kept for this box (a deleted or hidden report goes), unless the read was cut
      // at LIMIT: then older kept ones stay.
      box.state = rows.length >= LIMIT ? "part" : "ok";
      if (box.state === "ok") for (const [id, r] of byId) if (r.lat >= s && r.lat <= n && r.lon >= w && r.lon <= e) byId.delete(id);
      rows.forEach((r) => byId.set(r.id, r));
      saveKept();
      box.rows = inBox([s, w, n, e]);
      changed();
      return box.rows;
    }).catch(() => { box.p = null; box.at = 0; box.state = "fail"; return box.rows; });
    return box.p;
  }
  // How a spot's reports were read: the box around it read last (the spot card's half-degree box).
  const stateAt = (lat, lon) => { const b = boxes.get(boxOf([lat - 0.5, lon - 0.5, lat + 0.5, lon + 0.5]).key); return b ? b.state : ""; };
  // What is known now (no asking): the shown reports in a box, newest first, without riders hidden on this phone.
  // set: whose kinds (KINDS sets), "road" when not said.
  function inBox(b, all, set) {
    const [s, w, n, e] = Array.isArray(b) ? b : [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()];
    const rows = [...byId.values()].filter((r) => alive(r) && inSet(r, set) && r.lat >= s && r.lat <= n && r.lon >= w && r.lon <= e);
    const mod = window.tfMod;
    return (mod && !all ? mod.filter(rows).rows : rows).sort((a, b2) => Date.parse(b2.created_at) - Date.parse(a.created_at));
  }
  // all: riders hidden on this phone too (to count them).
  const near = (lat, lon, m = NEAR_M, all, set) => { const [y, x] = mPer(lat), dy = Math.max(0.01, m / y), dx = Math.max(0.015, m / x); return inBox([lat - dy, lon - dx, lat + dy, lon + dx], all, set).filter((r) => metres([lat, lon], [r.lat, r.lon]) <= m); };

  // ---------- a route (moto.js closuresOf) ----------
  // A route's box (one read, even across provinces: there are few reports in 30 days). Asked as soon as a route is
  // checked, so it comes in while the rest is checked.
  const routeBox = (line) => {
    let s = 90, w = 180, n = -90, e = -180;
    line.forEach(([a, b]) => { s = Math.min(s, a); n = Math.max(n, a); w = Math.min(w, b); e = Math.max(e, b); });
    return [s - 0.01, w - 0.01, n + 0.01, e + 0.01];
  };
  const prefetch = (line) => { loadNotes(); return load(routeBox(line)); };   // and the road report sites (below), for notesFor
  // The reports within 60 m of a route's points: { list: [{ r, hit (the route's sample there) }], failed }. Waits at most
  // 3 s for the read (the closure card never waits long on them); past that it uses what this phone kept, and says so.
  async function alongRoute(line, nearFn) {
    const b = routeBox(line);
    let late = false;
    await Promise.race([load(b), new Promise((ok) => setTimeout(() => { late = true; ok(); }, 3000))]);
    const list = [];
    inBox(b).forEach((r) => { const hit = nearFn([r.lat, r.lon], 60); if (hit) list.push({ r, hit }); });
    const st = (boxes.get(boxOf(b).key) || {}).state;
    return { list, failed: missing ? [] : late || st === "fail" ? ["rider road reports"] : st === "part" ? ["some rider road reports"] : [] };
  }

  // ---------- local road report sites (alex 2026-12-08: the Hurley from isurvivedthehurley.com) ----------
  // The newest posts of a road's own report site, read every 2 hours by scripts/build-road-notes.mjs into Supabase
  // Storage. Shown with the site's name and the post's date, "may be out of date"; a post older than NOTE_DAYS isn't
  // quoted (the card links to the site instead). Never changes a route by itself. Kept on this phone for no signal.
  const NOTES = "https://fohdmserpbkurcvcrbbb.supabase.co/storage/v1/object/public/live/road-notes.json", NKEY = "tf:roadNotes", NOTE_DAYS = 45;
  let notes = (() => { try { const v = JSON.parse(localStorage.getItem(NKEY) || "null"); return v && Array.isArray(v.roads) ? v.roads : []; } catch { return []; } })();
  let notesAt = 0, notesP = null;
  function loadNotes() {
    if (Date.now() - notesAt < TTL * 2) return Promise.resolve(notes);
    return notesP || (notesP = fetch(NOTES, { signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined }).then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (j && Array.isArray(j.roads)) { notes = j.roads; try { localStorage.setItem(NKEY, JSON.stringify({ roads: notes })); } catch {} }
      notesAt = Date.now();
      return notes;
    }).catch(() => notes).finally(() => { notesP = null; }));
  }
  const reOf = (x) => { try { return x && x.re ? new RegExp(x.re, "i") : null; } catch { return null; } };
  const freshPost = (x) => { const p = x && x.posts && x.posts[0]; return p && (p.x || p.t) && Date.now() - Date.parse(p.d) < NOTE_DAYS * DAY && Date.parse(p.d) < Date.now() + DAY ? p : null; };
  const postDate = (p) => new Date(p.d).toLocaleDateString(window.tfLang && window.tfLang.lang === "fr" ? "fr-CA" : "en-CA", { month: "short", day: "numeric", year: "numeric" });
  const safeUrl = (u) => (/^https:\/\//.test(u || "") ? u : "");
  const short = (q, n) => (q.length > n ? q.slice(0, n).replace(/\s+\S*$/, "") + "…" : q);
  // One line for Plan a route's closure check.
  const noteLabel = (x, p) => `${x.name}, latest post on ${x.src} (${postDate(p)}): “${short(p.x || p.t, 170)}” May be out of date`;
  // A road's site only counts where that road is (its box, [s, w, n, e]): another "Hurley Road" elsewhere isn't the Hurley.
  const inRoadBox = (x, pts) => !Array.isArray(x.box) || x.box.length !== 4 || pts.some((q) => q && q[0] >= x.box[0] && q[0] <= x.box[2] && q[1] >= x.box[1] && q[1] <= x.box[3]);
  // The roads among these road names (a route's, line its points) that have a recent post: [{ re, label }]. Waits at most
  // 2 s for the file.
  async function notesFor(names, line) {
    await Promise.race([loadNotes(), new Promise((ok) => setTimeout(ok, 2000))]);
    return notes.map((x) => ({ x, re: reOf(x), p: freshPost(x) })).filter((o) => o.re && o.p && names.some((n) => o.re.test(n)) && (!line || inRoadBox(o.x, line))).map((o) => ({ re: o.re, label: noteLabel(o.x, o.p) }));
  }
  // The card section for one road (x): the newest post, quoted, with its date and a link to the site.
  function noteHtml(x) {
    const p = freshPost(x), url = safeUrl(x.url);
    const link = (t) => (url ? ` <a href="${esc(url)}" target="_blank" rel="noopener">${esc(t)}</a>` : "");
    if (!p) return `<div class="rn"><h4>${esc(`Road reports on ${x.src}`)}</h4><p class="mt-note">${esc(`No post there in the last ${NOTE_DAYS} days.`)}${link("See the site")}</p></div>`;
    const pu = safeUrl(p.u) || url;
    // The site's own title and words stay as written (translate="no"): the French pass must not change a report.
    return `<div class="rn"><h4>${esc(`Latest from ${x.src}`)}</h4><p>${p.t ? `<b translate="no">${esc(p.t)}</b> ` : ""}<span class="mt-note">${esc(`Posted ${postDate(p)}`)}</span></p>${p.x ? `<blockquote class="rn-q" translate="no">“${esc(p.x)}”</blockquote>` : ""}`
      + `<p class="mt-note">From the site's own posts, may be out of date. Not checked by Trail Finder.${pu ? ` <a href="${esc(pu)}" target="_blank" rel="noopener">Read it there</a>` : ""}</p></div>`;
  }
  // Roads matching a tapped road's name (where it is) or an ADV route id.
  const notesOf = (o) => notes.filter((x) => o.route ? (x.routes || []).includes(o.route) : o.name && reOf(x) && reOf(x).test(o.name) && inRoadBox(x, [[o.lat, o.lon]]));
  // An ADV route's card (moto.js tripHtml): fills box with its road's site posts, if it has a site.
  async function noteFill(box, o) {
    const paint = () => { if (box.isConnected) box.innerHTML = notesOf(o).map(noteHtml).join(""); };
    paint();
    await loadNotes();
    paint();
  }

  // ---------- a tapped road's card (moto.js renderSpot) ----------
  const signedIn = () => !!(acct && acct.enabled && acct.signedIn && acct.signedIn());
  async function fill(box, o) {
    if (!box) return;
    const set = o.set === "ski" || o.set === "hazard" ? o.set : "road", T = TEXT[set], R = set === "ski" ? NEAR_SKI_M : set === "hazard" ? NEAR_HAZ_M : NEAR_M;
    const kinds = Object.entries(KINDS).filter(([, k]) => k.sets.includes(set));
    const paint = () => {
      if (o.isCurrent && !o.isCurrent()) return;
      if (missing) { box.innerHTML = ""; box.hidden = true; return; }
      box.hidden = false;
      const st = stateAt(o.lat, o.lon);
      const rows = near(o.lat, o.lon, R, false, set), me = acct && acct.user ? acct.user.id : null, mod = window.tfMod;
      const hiddenN = mod ? near(o.lat, o.lon, R, true, set).length - rows.length : 0;
      const waiting = queue().filter((q) => inSet(q, set) && metres([o.lat, o.lon], [q.lat, q.lon]) <= R).length;
      const list = rows.length ? `<ul class="rr-list">${rows.map((r) => { const k = kindOf(r.kind); return `<li style="opacity:${fade(r).toFixed(2)}"><span class="rr-ic" aria-hidden="true">${window.tfLine ? window.tfLine(k.icon, 18) : ""}</span><div><b>${esc(k.label)}</b> <span class="mt-note">${esc(agoText(r))}</span> <span class="mt-note">${esc(dateText(r))}</span>${set === "hazard" ? ` <span class="mt-note">${esc(awayText(metres([o.lat, o.lon], [r.lat, r.lon])))}</span>` : ""}${r.user_id === me ? ` <span class="mt-note">(you)</span>` : ""}${r.note ? `<div class="rr-note">${esc(r.note)}</div>` : ""}${mod ? mod.buttons("road", r.id, r.user_id) : ""}</div>${r.user_id === me ? `<button type="button" class="mt-link rr-del" data-id="${r.id}">${Date.now() - Date.parse(r.created_at) < UNDO_MS ? esc(T.undo) : "Delete"}</button>` : ""}</li>`; }).join("")}</ul>`
        : st === "fail" ? `<p class="mt-note">${esc(T.fail)}</p>`
        : st === "" ? `<p class="mt-note">${esc(T.loading)}</p>`
        : `<p class="mt-note">${esc(T.none)}</p>`;
      const form = signedIn()
        ? `<div class="rr-form"><p class="mt-note">${esc(T.seen)} Pick what it is, then confirm: it posts at this spot${navigator.onLine ? "" : " when you're back online"}. Everyone can read it (never your name or email).</p>
          <input type="text" maxlength="280" aria-label="Optional note" placeholder="Add a note first (optional)">
          <div class="rr-pick" role="group" aria-label="${esc(T.group)}">${kinds.map(([c, k]) => `<button type="button" data-rr="${c}">${window.tfLine ? window.tfLine(k.icon, 16) : ""}${esc(k.label)}</button>`).join("")}</div>
          <div class="rr-sure" hidden><p></p><div class="rr-pick"><button type="button" class="go" data-rr-yes>Post it</button><button type="button" data-rr-no>Cancel</button></div></div>
          ${set === "hazard" ? `<p class="mt-note rr-min">${minLink("Also report it to Avalanche Canada")} <span>(their own form: Trail Finder never sends it for you)</span></p>` : ""}
          <p class="mt-note rr-msg" role="status">${waiting ? `${waiting === 1 ? T.one : `${waiting} ${T.many}`} waiting for signal to post.` : ""}</p></div>`
        : `<p><button type="button" class="mt-link rr-in">${esc(T.in)}</button> <span class="mt-note">${esc(T.read)}</span></p>${set === "hazard" ? `<p class="mt-note rr-min">${minLink("Report it to Avalanche Canada")}</p>` : ""}`;
      const road = o.road ? String(o.road() || "") : "";
      box.innerHTML = `${road ? notesOf({ name: road, lat: o.lat, lon: o.lon }).map(noteHtml).join("") : ""}<h4>${esc(T.h)}</h4>${mod ? mod.hiddenLine(hiddenN) : ""}${list}<p class="mt-note">${esc(T.by)}, may be out of date. Not checked by Trail Finder. ${set === "ski" ? "Each note shows for 1 to 5 days, by kind." : set === "hazard" ? "Avalanches show for 7 days, crevasses for 30." : `Each report shows for up to ${MAX_DAYS} days.`}</p>${form}`;
      wire();
    };
    const wire = () => {
      box.querySelectorAll(".rr-del").forEach((b) => b.addEventListener("click", async () => {
        b.disabled = true;
        await acct.load();
        const { error } = acct.client ? await acct.client.from("road_reports").delete().eq("id", +b.dataset.id) : { error: 1 };
        if (error) { b.disabled = false; b.textContent = "Couldn't delete"; return; }
        byId.delete(+b.dataset.id); saveKept(); changed(); paint();
      }));
      const inBtn = box.querySelector(".rr-in");
      if (inBtn) inBtn.addEventListener("click", () => { if (acct.open) acct.open(); else { const a = document.querySelector(".acct-btn"); if (a) a.click(); } });
      const note = box.querySelector(".rr-form input"), msg = box.querySelector(".rr-msg");
      // A tap picks the kind and asks first (alex 2026-12-08, "Confirm + undo": one tap posted at once, and a washout, a
      // locked gate or snow sends other riders' routes around the spot for 7 days). "Post it" posts; the rider's own
      // report then shows "Remove my report" for 10 minutes, and "Delete" after that.
      const pick = box.querySelector(".rr-form > .rr-pick"), sure = box.querySelector(".rr-sure");
      let picked = null;
      const ask = (b) => {
        picked = b; const k = kindOf(b.dataset.rr);
        sure.querySelector("p").textContent = `Post “${k.label}” at this spot? ${set !== "road" ? `Everyone sees it for up to ${k.days === 1 ? "1 day" : `${k.days} days`}.` : AVOIDS.has(b.dataset.rr) ? "Other riders see it, and routes planned with Today's road conditions on go around it for 7 days." : `Other riders see it for up to ${k.days} days.`}`;
        pick.hidden = true; sure.hidden = false; msg.textContent = "";
      };
      const back = () => { picked = null; sure.hidden = true; pick.hidden = false; };
      box.querySelectorAll("[data-rr]").forEach((b) => b.addEventListener("click", () => ask(b)));
      if (sure) sure.querySelector("[data-rr-no]").addEventListener("click", back);
      if (sure) sure.querySelector("[data-rr-yes]").addEventListener("click", async () => {
        const b = picked; if (!b) return;
        back();
        box.querySelectorAll("[data-rr]").forEach((x) => { x.disabled = true; x.setAttribute("aria-pressed", String(x === b)); });
        msg.textContent = "Posting…";
        const row = { kind: b.dataset.rr, lat: +o.lat.toFixed(5), lon: +o.lon.toFixed(5), road_name: o.road ? String(o.road()).slice(0, 120) || null : null, note: note.value.trim().slice(0, 280) || null };
        const r = await post(row);
        box.querySelectorAll("[data-rr]").forEach((x) => { x.disabled = false; x.removeAttribute("aria-pressed"); });
        if (r === "queued") { note.value = ""; msg.textContent = "No signal: saved on this phone, it posts when you're back online within 2 days."; return; }
        if (r) {
          // The daily limit (tf_road_room) shows as a row-level security refusal: ask it, so the message is the right one.
          const full = /row-level|policy/i.test(r) && acct.client ? await acct.client.rpc("tf_road_room").then((x) => x.data === false, () => false) : false;
          msg.textContent = full ? T.full : T.err;
          return;
        }
        note.value = "";
        await load([o.lat - 0.5, o.lon - 0.5, o.lat + 0.5, o.lon + 0.5], true);
        paint();
        const m2 = box.querySelector(".rr-msg"); if (m2) m2.textContent = `Posted. A mistake? Tap “${T.undo}” beside it in the next 10 minutes (Delete after that).`;
      });
    };
    const read = load([o.lat - 0.5, o.lon - 0.5, o.lat + 0.5, o.lon + 0.5]);   // asked before the first drawing, so it says "Loading…", not an earlier read's "Couldn't load"
    paint();
    // The reports show as soon as they are read. They used to wait for the road report sites' file too (loadNotes, up to
    // 8 s on a weak signal), which a Skiing parking card never shows (coordinator 2026-12-11: the "Trailhead notes" check
    // took 2 to 3 s on its first card). A road's card asks for that file alongside and adds its note when it comes,
    // unless a note is being typed or a report confirmed by then (a repaint would wipe it).
    const road0 = o.road ? notesOf({ name: String(o.road() || ""), lat: o.lat, lon: o.lon }).length : 0;
    const sites = o.road ? loadNotes() : null;
    await read;
    // Not over a note being typed or a report being confirmed (ADV bug hunt M10, 2026-12-11: a weak signal's slow read
    // wiped the rider's note).
    const busy = () => { const inp = box.querySelector(".rr-form input"), sure = box.querySelector(".rr-sure"); return (inp && inp.value) || (sure && !sure.hidden); };
    if (box.isConnected && !busy()) paint();
    if (sites) {
      await sites;
      if (box.isConnected && notesOf({ name: String(o.road() || ""), lat: o.lat, lon: o.lon }).length !== road0 && !busy()) paint();
    }
  }

  // ---------- posting, and reports made with no signal ----------
  function queue() { try { const v = JSON.parse(localStorage.getItem(QKEY) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } }
  const putQueue = (q) => { try { if (q.length) localStorage.setItem(QKEY, JSON.stringify(q.slice(-30))); else localStorage.removeItem(QKEY); } catch {} };
  const offlineErr = (e) => !navigator.onLine || /fetch|network|load failed/i.test(String(e && (e.message || e)));
  // null when posted, "queued" when kept for later, or the error message.
  // A kept report remembers who made it (uid), so it never posts under another account signed in later (ADV bug hunt T11).
  const uidNow = () => (acct && acct.user && acct.user.id) || null;
  // On a cold start with no signal the account may not be read yet: up to 1.5 s for it (from the phone's saved session).
  const keep = async (row) => {
    if (!uidNow() && acct && acct.load) await Promise.race([Promise.resolve().then(() => acct.load()).catch(() => {}), new Promise((ok) => setTimeout(ok, 1500))]);
    putQueue([...queue(), { ...row, made: Date.now(), uid: uidNow() }]);
    return "queued";
  };
  async function post(row) {
    if (!navigator.onLine) return keep(row);
    try {
      await acct.load();
      if (!acct.client || !acct.user) return "Sign in first.";
      const { error } = await acct.client.from("road_reports").insert(row);
      if (!error) return null;
      if (offlineErr(error)) return keep(row);
      return error.message || "error";
    } catch (e) {
      if (offlineErr(e)) return keep(row);
      return (e && e.message) || "error";
    }
  }
  let flushing = false;
  async function flush() {
    const q = queue();
    if (flushing || !q.length || !navigator.onLine || !acct || !acct.enabled) return;
    flushing = true;
    try {
      await acct.load();
      if (!acct.client || !acct.user) return;
      const left = [], tried = new Set(q.map((x) => x.made)), me = acct.user.id;
      let lost = 0;
      for (const { made, tries = 0, uid, ...row } of q) {
        // A report older than its kind's days is dropped; one made a while ago says when it was seen.
        // The server dates a report when it arrives, so one seen days ago would show as today's and send routes around
        // it for 7 more days: after 2 days with no signal it is dropped (ADV bug hunt M8, 2026-12-11).
        const k = kindOf(row.kind);
        if (!k || Date.now() - made > Math.min(k.days, 2) * DAY) { if (!uid || uid === me) lost++; continue; }   // said below too (ADV bug hunt V21, 2026-12-25)
        if (uid && uid !== me) { left.push({ made, tries, uid, ...row }); continue; }   // waits for its own rider
        const late = Date.now() - made > 30 * 60000 ? `(${new Date(made).toLocaleString(window.tfLang && window.tfLang.lang === "fr" ? "fr-CA" : "en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}) ` : "";
        try {
          const { error } = await acct.client.from("road_reports").insert({ ...row, note: late || row.note ? (late + (row.note || "")).trim().slice(0, 280) : null });
          // Kept for the next try unless the report itself can't be taken (outside Canada, a bad kind): a busy server or
          // an old sign-in gets more tries (5).
          if (error && !/check constraint|23514/i.test(`${error.message} ${error.code}`) && (offlineErr(error) || tries < 4)) left.push({ made, tries: offlineErr(error) ? tries : tries + 1, uid, ...row });
          else if (error) lost++;
        } catch { left.push({ made, tries, uid, ...row }); }
      }
      // Never dropped without a word (ADV bug hunt T11).
      if (lost && window.tfToast) window.tfToast(lost === 1 ? "A report saved with no signal couldn't be posted." : `${lost} reports saved with no signal couldn't be posted.`);
      putQueue([...left, ...queue().filter((x) => !tried.has(x.made))]);   // and any made while this ran
      boxes.clear();
      changed();
    } finally { flushing = false; }
  }
  window.addEventListener("online", flush);
  window.addEventListener("tf:account", flush);
  setTimeout(flush, 4000);
  document.addEventListener("tf:modchange", changed);

  const css = document.createElement("style");
  css.textContent = `
.rr-list { list-style: none; margin: 4px 0 6px; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.rr-list li { display: flex; gap: 8px; align-items: flex-start; padding: 7px 9px; border: 1px solid var(--line); border-radius: 9px; }
.rr-list .rr-ic { color: var(--ink-warn, #b45309); line-height: 1; padding-top: 2px; }
.rr-list .rr-note { margin-top: 2px; }
.rr-list .rr-del { margin-left: auto; font-size: .8rem; flex: none; }
.rr-form input { width: 100%; box-sizing: border-box; font: inherit; padding: 8px 10px; border: 1px solid var(--line); border-radius: 9px; background: var(--bg); color: var(--fg); margin: 4px 0 8px; }
.rr-form { margin-top: 10px; }
.rr-pick { display: flex; flex-wrap: wrap; gap: 6px; }
.rr-pick button { display: inline-flex; align-items: center; gap: 6px; font: inherit; font-weight: 600; min-height: 40px; padding: 6px 11px; border-radius: 999px; border: 1px solid var(--line); background: var(--chip); color: var(--fg); cursor: pointer; }
.rr-pick button[aria-pressed="true"] { background: #b45309; color: #fff; border-color: transparent; }
.rr-pick button:disabled { opacity: .6; cursor: default; }
.rr-pick button.go { background: #b45309; color: #fff; border-color: transparent; }
.rr-sure p { margin: 0 0 8px; font-size: .9rem; font-weight: 600; }
.rr-pick[hidden], .rr-sure[hidden] { display: none; }
.rr-box .mt-note { color: var(--muted); font-size: .76rem; margin: 0; }
.rr-box .mt-link { border: 0; background: none; padding: 0; color: var(--fg); font: inherit; font-weight: 700; text-decoration: underline; cursor: pointer; }
.rr-box h4 { margin: 0 0 4px; }
.rn { margin-bottom: 12px; }
.rn p { margin: 4px 0; }
.rn-q { margin: 6px 0; padding: 7px 10px; border-left: 3px solid #b45309; background: var(--chip); border-radius: 0 9px 9px 0; font-size: .9rem; }`;
  document.head.appendChild(css);

  window.tfRoadReports = {
    KINDS, load, inBox, near, alive, fade, label, prefetch, alongRoute, fill, notesFor, noteFill,
    ready: () => !missing,
    onChange: (f) => listeners.add(f),
  };
})();
