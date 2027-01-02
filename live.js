// Live location with friends and family: "📡 Share my live location" on the Ride (Track) page and in More, in every sport.
// - Start sharing sends where you are every 15 s to a group named by a random code, and gives you a link to send
//   (#live=<code>). Whoever opens it sees you on the map, with your name, the last hour of your track, how long ago
//   the phone last sent, and when you said you'd be back ("Overdue" in red once that time has passed). No sign-in.
// - Riding together: a friend who opened your link taps "Share mine too" and joins the same group, so everyone sees
//   everyone. Up to 20 people in a group.
// - The share stops by itself after the hours you picked (2 to 24), or with Stop sharing,
//   which takes your dot off everyone's map at once. The server forgets a dot 2 hours after its last update.
// - On the website, a phone only sends while Trail Finder is open on screen (web pages are paused when the phone
//   locks). In the iPhone app the app's own GPS keeps sending with the phone locked (TrailGps "live" in ios-app).
// - Group ride (Adventure moto, alex 2026-12-07): the same share, in riders' words ("Start a group ride", "Join the
//   group ride"), and a bar over the map with every rider in the group, how far each is from you in a straight line and
//   when their phone last sent. A tap on a rider shows them on the map; "Everyone" fits the whole group. Each rider
//   joins only by tapping Join (nothing is shared without it), and the bar shows only in Adventure moto. The dots and
//   tracks are ordinary map pins and lines, so the iPhone's and Android's native 3D show them too (native-pins.js,
//   native-map.js), and the bar sits over the native map like the page's other bars.
// Server side: supabase/live-share.sql (live_put / live_get / live_stop; the table itself is closed).
(() => {
  "use strict";
  const map = window.tfLeaflet;
  const acct = window.tfAccount;
  if (!map || !window.L || !acct || !acct.enabled) return;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // Kept on this phone only (never synced to an account: the secret must stay on the phone that shares)
  const ls = {
    get(k, d) { try { const v = localStorage.getItem("tf:" + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { if (v == null) localStorage.removeItem("tf:" + k); else localStorage.setItem("tf:" + k, JSON.stringify(v)); } catch {} },
  };
  const rand = (n) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map((b) => "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"[b % 57]).join(""); };
  const CODE_RE = /^[A-Za-z0-9_-]{12,40}$/;
  const SEND_MS = 15000, SAVER_MS = 30000, POLL_MS = 15000, STALE_MS = 10 * 60000;
  const sportNow = () => ["ski", "hunt", "fish", "moto", "hike"].find((s) => document.body.classList.contains("sport-" + s)) || "mtb";
  const SPORT_WORD = { mtb: "riding", ski: "skiing", hunt: "hunting", fish: "fishing", moto: "riding", hike: "hiking" };
  const linkOf = (grp) => `${location.origin}${location.pathname}#live=${grp}`;
  // Adventure moto calls it a group ride (the same share): its own words in the dialog, and the riders' bar on the map.
  const ride = () => sportNow() === "moto";

  async function rpc(fn, args, ms) {   // ms: given up after that long with no answer (Stop sharing tries again)
    const ab = ms ? new AbortController() : null, abT = ab ? setTimeout(() => ab.abort(), ms) : 0;
    try {
      const r = await fetch(`${acct.url}/rest/v1/rpc/${fn}`, {
        method: "POST",
        headers: { apikey: acct.key, Authorization: `Bearer ${acct.key}`, "Content-Type": "application/json" },
        body: JSON.stringify(args), ...(ab ? { signal: ab.signal } : {}),
      });
      if (!r.ok) {
        const t = await r.text().catch(() => "");
        throw Object.assign(new Error(/busy/.test(t) ? "Too many people sharing right now, try again later." : /not yours/.test(t) ? "This share belongs to another phone." : /live_put|function|schema/i.test(t) ? "Live location isn't available right now. Try again later." : "The server couldn't do that right now. Try again in a moment."), { raw: t, status: r.status });
      }
      return r.status === 204 ? null : await r.json();
    } finally { clearTimeout(abT); }   // the answer's body too: it can stall after its first line
  }

  const css = document.createElement("style");
  css.textContent = `
dialog.live { border: 1px solid var(--line); border-radius: 16px; background: var(--panel); color: var(--fg); padding: 16px; width: min(440px, calc(100vw - 32px)); max-height: min(80dvh, 640px); overflow: auto; box-sizing: border-box; box-shadow: 0 10px 40px rgba(0,0,0,.3); font: inherit; }
dialog.live::backdrop { background: rgba(0,0,0,.4); }
dialog.live h2 { margin: 0 0 4px; font-family: var(--font-display); font-size: 1.25rem; padding-right: 36px; }
dialog.live .lv-x { position: absolute; top: 10px; right: 10px; font: inherit; font-size: 1.1rem; width: 36px; height: 36px; border-radius: 50%; border: 1px solid var(--line); background: transparent; color: var(--fg); cursor: pointer; }
dialog.live p { margin: 6px 0; line-height: 1.35; }
dialog.live .lv-note { color: var(--muted); font-size: .84rem; }
dialog.live label { display: block; font-weight: 700; font-size: .85rem; margin: 10px 0 4px; }
dialog.live input, dialog.live select { font: inherit; font-size: 16px; width: 100%; box-sizing: border-box; padding: 9px 10px; border-radius: 10px; border: 1px solid var(--line); background: var(--bg); color: var(--fg); }
dialog.live .lv-row { display: flex; gap: 8px; }
dialog.live .lv-row > * { flex: 1; min-width: 0; }
dialog.live .lv-go { display: block; width: 100%; margin-top: 14px; font: inherit; font-weight: 800; padding: 12px; border-radius: 12px; border: 0; background: var(--cta); color: var(--cta-fg); cursor: pointer; }
dialog.live .lv-btn { font: inherit; font-weight: 700; padding: 10px; border-radius: 12px; border: 1px solid var(--line); background: var(--chip, transparent); color: var(--fg); cursor: pointer; }
dialog.live .lv-stop { width: 100%; margin-top: 10px; color: var(--err, #c0392b); }
dialog.live .lv-on { display: flex; align-items: center; gap: 8px; font-weight: 800; color: var(--ink-ok, #2b8a3e); }
dialog.live .lv-on::before { content: ""; width: 10px; height: 10px; border-radius: 50%; background: #2b8a3e; animation: lvPulse 1.6s infinite; }
dialog.live .lv-link { font-size: .8rem; word-break: break-all; color: var(--muted); user-select: all; -webkit-user-select: all; }
dialog.live h3 { margin: 14px 0 4px; font-size: .74rem; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
dialog.live ul { list-style: none; margin: 0; padding: 0; }
dialog.live li button { display: flex; align-items: center; gap: 10px; width: 100%; text-align: left; font: inherit; padding: 8px 4px; border: 0; border-top: 1px solid var(--line); background: transparent; color: var(--fg); cursor: pointer; }
dialog.live li small { display: block; color: var(--muted); font-size: .8rem; }
dialog.live li .late { color: var(--err, #c0392b); font-weight: 700; }
dialog.live .lv-err { color: var(--err, #c0392b); font-weight: 700; }
dialog.live label.lv-check { display: flex; align-items: center; gap: 10px; font-weight: 600; font-size: .9rem; margin: 14px 0 0; }
dialog.live label.lv-check input { width: 20px; height: 20px; flex: none; margin: 0; accent-color: #2f8a3e; }
.lv-pin { width: 30px; height: 30px; border-radius: 50%; border: 3px solid #fff; box-shadow: 0 1px 6px rgba(0,0,0,.45); color: #fff; font: 800 14px/24px system-ui, sans-serif; text-align: center; box-sizing: border-box; }
.lv-pin.two { font-size: 12px; letter-spacing: -.02em; }
.lv-meet { width: 30px; height: 30px; border-radius: 8px; background: #1c1c1e; color: #fff; border: 2px solid #fff; box-shadow: 0 1px 6px rgba(0,0,0,.45); box-sizing: border-box; display: flex; align-items: center; justify-content: center; }
.lv-meet svg { width: 18px; height: 18px; }
.lv-pin.stale { filter: grayscale(.8); opacity: .75; }
.lv-pin.lost { border-color: #c92a2a; }
.leaflet-tooltip.lv-name.lost { background: #c92a2a; border-color: #c92a2a; color: #fff; }
.leaflet-tooltip-top.lv-name.lost::before { border-top-color: #c92a2a; }
.lv-pin.late { border-color: #e03131; animation: lvRing 1.4s infinite; }
dialog.live .lv-pin { flex: none; }
.leaflet-tooltip.lv-name { font-weight: 800; padding: 1px 6px; border-radius: 8px; }
@keyframes lvPulse { 50% { opacity: .35; } }
@keyframes lvRing { 0%, 100% { box-shadow: 0 0 0 1.5px #000a, 0 2px 6px #0009; } 50% { box-shadow: 0 0 0 6px rgba(224,49,49,.35), 0 2px 6px #0009; } }
@media (prefers-reduced-motion: reduce) { dialog.live .lv-on::before, .lv-pin.late { animation: none; } }
.lv-bar { position: absolute; z-index: 560; top: 12px; left: 60px; max-width: min(620px, calc(100% - 260px)); display: flex; align-items: center; gap: 6px; padding: 6px; box-sizing: border-box;
  border-radius: 14px; border: 1px solid var(--line); background: var(--panel); color: var(--fg); box-shadow: 0 2px 10px rgba(0,0,0,.2); font-size: .82rem; }
.lv-bar[hidden] { display: none; }
.lv-bar button { font: inherit; color: inherit; cursor: pointer; }
.lv-bar .lv-head { flex: none; display: inline-flex; align-items: center; gap: 5px; font-weight: 800; padding: 6px 8px; border-radius: 10px; border: 0; background: transparent; }
.lv-bar .lv-head svg { width: 18px; height: 18px; }
.lv-bar .lv-chips { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; -webkit-overflow-scrolling: touch; min-width: 0; }
.lv-bar .lv-chips::-webkit-scrollbar { display: none; }
.lv-bar .lv-chip { flex: none; display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px 4px 4px; border-radius: 999px; border: 1px solid var(--line); background: var(--chip, transparent); text-align: left; line-height: 1.15; }
.lv-bar .lv-chip.lv-every { padding: 4px 10px; font-weight: 800; }
.lv-bar .lv-chip b { display: block; font-size: .82rem; max-width: 110px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lv-bar .lv-chip small { display: block; color: var(--muted); font-size: .72rem; white-space: nowrap; }
.lv-bar .lv-chip small .late { color: var(--err, #c0392b); font-weight: 700; }
.lv-bar .lv-chip.lost { border-color: #c92a2a; box-shadow: inset 0 0 0 1px #c92a2a; }
.lv-bar .lv-pin { width: 26px; height: 26px; border-width: 2px; font-size: 12px; line-height: 22px; animation: none; }
.lv-bar .lv-pin.two { font-size: 10px; }
.lv-bar .lv-wait { color: var(--muted); padding: 0 6px; white-space: nowrap; }
@media (max-width: 760px) { .lv-bar { top: calc(env(safe-area-inset-top, 0px) + 72px); left: 12px; right: 12px; max-width: none; } }`;
  document.head.append(css);

  // ---------- my share ----------
  // me: { grp, id, secret, name, due (ms or null), until (ms), since (ms) } while sharing, else null
  let me = ls.get("liveShare", null);
  if (me && !(me.until > Date.now())) { me = null; ls.set("liveShare", null); }
  let watch = null, lastFix = null, fixAt = 0, lastSent = 0, sendErr = "", sending = false, again = false;   // again: a new position came by a forced send while another was on its way
  let putting = "";   // the secret of the share whose position is on its way
  const sharing = () => !!me;

  function startGps() {
    if (watch != null || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((p) => { lastFix = p; fixAt = Date.now(); send(true); }, () => {}, { enableHighAccuracy: true, maximumAge: 60000, timeout: 20000 });
    watch = navigator.geolocation.watchPosition((p) => { lastFix = p; fixAt = Date.now(); send(); }, (e) => { if (e.code === 1) { sendErr = "Location is turned off for Trail Finder, so nothing is sent."; render(); } },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
  }
  function stopGps() { if (watch != null) navigator.geolocation.clearWatch(watch); watch = null; }
  // The blue dot's fixes count too (it may already be watching)
  window.addEventListener("tf:you", (e) => { if (e.detail && !e.detail.compass) { lastFix = { coords: { latitude: e.detail.lat, longitude: e.detail.lon, accuracy: e.detail.acc || null, speed: null }, timestamp: Date.now() }; fixAt = Date.now(); send(); } });
  // The server dates a position when it arrives, so an old one (the page back after an hour, a sport switched) showed
  // friends where the rider was then as "just now" (ADV bug hunt V19, 2026-12-25). Older than 5 minutes: a new one first.
  const OLD_FIX_MS = 5 * 60000;
  let asking = false;
  function freshFix() {
    if (asking || !navigator.geolocation) return;
    asking = true;
    navigator.geolocation.getCurrentPosition((p) => { asking = false; lastFix = p; fixAt = Date.now(); send(true); },
      () => { asking = false; if (me) { sendErr = "Waiting for a new GPS position: it sends as soon as there is one."; render(); } }, { enableHighAccuracy: true, maximumAge: 60000, timeout: 20000 });
  }

  // Group ride extras (supabase/live-share-2.sql): the phone's battery level and a meeting spot go with the position.
  // ext: whether the server takes them (null until known). A server without them yet answers that it has no such
  // function: the position goes again without them, and the meeting spot waits.
  let ext = null, meetDirty = false, bat = null, myMeetAt = null;   // myMeetAt: my meeting spot's time on the server's clock (T19)   // bat: { v (0-100), at (ms) }
  const sendMs = () => (me && me.saver ? SAVER_MS : SEND_MS);
  const noExt = (e) => e && (e.status === 404 || /PGRST202|Could not find the function|p_battery|p_meet/i.test(e.raw || ""));
  async function readBattery() {
    try {
      let v = null;
      if (CAP && CAP.nativePromise && (CAP.PluginHeaders || []).some((h) => h.name === "Device")) { const r = await CAP.nativePromise("Device", "getBatteryInfo", {}); if (r && r.batteryLevel != null && r.batteryLevel >= 0) v = r.batteryLevel; }
      else if (navigator.getBattery) { const b = await navigator.getBattery(); v = b.level; }
      if (v != null && isFinite(v)) bat = { v: Math.max(0, Math.min(100, Math.round(v * 100))), at: Date.now() };
    } catch {}
  }
  async function send(force) {
    if (!me || !lastFix) return;
    // A forced send (a sport switch, the page back) while another is on its way still asks for a new position when
    // the last one is old: it was dropped, and the share stayed on the old position (phone test advhunt5, 2026-12-26).
    // A new one that comes in meanwhile is sent after it (weak signal: it waited for the next GPS fix, 2027-01-02).
    if (sending) { if (force) { if (Date.now() - fixAt > OLD_FIX_MS) freshFix(); else again = true; } return; }
    if (Date.now() > me.until) { stop(true); return; }
    if (Date.now() - fixAt > OLD_FIX_MS) { if (force || meetDirty) freshFix(); return; }
    if (!force && !(meetDirty && ext !== false) && Date.now() - lastSent < sendMs()) return;   // a server without meeting spots: no send at each fix
    sending = true;
    const mine = me;   // this share: Stop sharing can be tapped at any wait below
    const c = lastFix.coords;
    const args = {
      p_grp: me.grp, p_id: me.id, p_secret: me.secret, p_name: me.name, p_sport: sportNow(),
      p_lat: +c.latitude.toFixed(6), p_lon: +c.longitude.toFixed(6), p_acc: c.accuracy == null ? null : Math.round(c.accuracy),
      p_speed: c.speed == null ? null : +c.speed.toFixed(1), p_due: me.due ? new Date(me.due).toISOString() : null, p_until: new Date(me.until).toISOString(),
    };
    // Battery only in a group ride (privacy.html says so)
    if (ride() && (!bat || Date.now() - bat.at > 60000)) await readBattery();
    if (me !== mine) { sending = again = false; if (me) send(true); return; }   // stopped meanwhile: nothing goes (2027-01-02)
    const extra = {};
    if (ride() && bat && Date.now() - bat.at < 5 * 60000) extra.p_battery = bat.v;
    const meetNow = meetDirty;
    putting = mine.secret;
    if (meetNow) extra.p_meet = me.meet ? { lat: me.meet.lat, lon: me.meet.lon } : {};
    try {
      if (ext !== false && Object.keys(extra).length) {
        try { await rpc("live_put", { ...args, ...extra }); ext = true; if (meetNow) { meetDirty = false; myMeetAt = Infinity; } }
        catch (e) { if (ext === true || !noExt(e)) throw e; ext = false; if (me === mine) await rpc("live_put", args); }
      } else await rpc("live_put", args);
      lastSent = Date.now(); sendErr = ext === false && meetDirty ? "The meeting spot couldn't be shared: the server doesn't take it yet." : "";
    } catch (e) {
      // The no-signal id still has an older share in this group (not stopped yet, or ended on this phone only): a new id.
      if (me && me === mine && me.nid && /not yours/.test(e.raw || "")) { me.id = rand(12); me.nid = false; ls.set("liveShare", me); nativeLive(); sending = false; putting = ""; return send(true); }
      sendErr = navigator.onLine === false ? "No signal: it sends again as soon as there is." : e.message; lastSent = Date.now() - sendMs() / 2;
    }
    putting = "";
    // Stopped while this position was on its way: it may have reached the server after the stop and put the dot back, so
    // the stop goes again now that it is answered (2027-01-02: friends could still see it for up to 2 hours).
    if (me !== mine) { sending = again = false; lastSent = 0; sendErr = ""; sendStop({ p_grp: args.p_grp, p_id: args.p_id, p_secret: args.p_secret }); if (me) send(true); else render(); return; }
    sending = false;
    render();
    // Not at once: the server leaves out a position that comes within 5 s of the last one it kept (live_put).
    if (again) { again = false; setTimeout(() => send(true), 6000); }
  }
  // In the iPhone app the app's GPS sends too, with the phone locked
  const CAP = window.Capacitor;
  const NATIVE = !!(CAP && CAP.isNativePlatform && CAP.isNativePlatform() && CAP.nativePromise && (CAP.PluginHeaders || []).some((h) => h.name === "TrailGps" && (h.methods || []).some((m) => m.name === "live")));
  function nativeLive() {
    if (!NATIVE) return;
    const args = me ? { url: `${acct.url}/rest/v1/rpc/live_put`, key: acct.key, grp: me.grp, id: me.id, secret: me.secret, name: me.name, sport: sportNow(), due: me.due || 0, until: me.until, every: me.saver ? 30 : 20 } : { grp: "" };   // every: builds that read it
    CAP.nativePromise("TrailGps", "live", args).catch(() => {});
  }
  window.addEventListener("tf:sport", () => { if (me) { nativeLive(); send(true); } });

  // The last group this phone started, for groups saved before "own" was kept.
  let lastOwn = ls.get("liveLastOwn", "");
  function start({ name, dueMin, hours, grp, bt }) {
    const now = Date.now();
    // The no-signal sharing's id when it has one (nearby.js, tf:nearbyId), so a rider who started there keeps one dot.
    // nearby.js keeps it as JSON (with its quotes): read it the same way, or it never matched and a rider who started
    // there showed twice, the internet copy going red with no signal (ADV bug hunt G1, 2026-12-17).
    const nid = (() => { const N = window.tfNearby; try { return N && N.on && N.on() && N.id ? N.id() : ls.get("nearbyId", null); } catch { return null; } })();
    const useNid = !!(nid && typeof nid === "string" && /^[A-Za-z0-9]{8,16}$/.test(nid));
    // Group with no signal already on: the group ride uses its code, so riders who join by the link and riders on
    // Bluetooth are one group (ADV bug hunt G3, 2026-12-17).
    const N0 = window.tfNearby;
    const btGrp = bt ? (() => { try { return N0 && N0.grp ? N0.grp() : ""; } catch { return ""; } })() : "";
    const led = !!btGrp && (() => { try { return !!(N0.lead && N0.lead()); } catch { return false; } })();   // this phone started it: still its own
    const own = !(grp && CODE_RE.test(grp)) && (!btGrp || led);
    if (!(grp && CODE_RE.test(grp)) && btGrp && CODE_RE.test(btGrp)) grp = btGrp;
    me = { grp: grp && CODE_RE.test(grp) ? grp : rand(16), id: useNid ? nid : rand(12), nid: useNid, secret: rand(32), name: (name || "").trim().slice(0, 40) || "Me",
      due: dueMin ? now + dueMin * 60000 : null, until: now + hours * 3600000, since: now };
    ls.set("liveShare", me); ls.set("liveName", me.name);
    addGroup(me.grp, own);
    if (own) { lastOwn = me.grp; ls.set("liveLastOwn", lastOwn); }
    lastSent = 0; sendErr = "";
    startGps(); nativeLive();
    if (lastFix) send(true);
    poll();
    syncCards();
  }
  async function stop(quiet) {
    const was = me;
    me = null; ls.set("liveShare", null);
    stopGps(); nativeLive();
    syncCards();
    if (was) sendStop({ p_grp: was.grp, p_id: was.id, p_secret: was.secret });
    if (!quiet && window.tfToast) window.tfToast("Stopped sharing your location");
    render(); poll();
  }
  // A stop with no signal is kept and sent once there is, so the dot doesn't stay on friends' maps for up to 2 hours
  // (ADV bug hunt T9). Kept 2 hours at most: the server drops a share by then anyway.
  // Each stop is kept (by its secret: one per share) until the server took it, and sent again at the next answer from
  // the server or when signal comes back.
  // And once more LATE_MS after the tap, whatever the first answer was: a position sent just before (here, or by the
  // app's own GPS: 15 s to connect, then 15 s of silence at most) can't be called back, and read after the stop it would
  // put the dot back.
  // Kept on the phone until then, so closing the app right after doesn't lose it. done: when the server took one.
  const LATE_MS = 60000;
  const stopsQ = () => (ls.get("liveStops", []) || []).filter((x) => x && x.p_secret && Date.now() - x.at < 2 * 3600000);
  function sendStop(a) {
    ls.set("liveStops", [...stopsQ().filter((x) => x.p_secret !== a.p_secret), { ...a, at: Date.now() }].slice(-5));
    flushStops();
  }
  let stopT = 0;
  const stopDue = (x) => !x.done || Date.now() >= x.at + LATE_MS, stopBusy = new Set();
  // Each on its own: an older share's stop that hangs never keeps a new one waiting (15 s at most, then sent again).
  async function flushStops() {
    if (navigator.onLine === false) return;
    await Promise.all(stopsQ().filter((x) => stopDue(x) && !stopBusy.has(x.p_secret + x.at)).map(async ({ at, done, ...a }) => {
      const k = a.p_secret + at, last = Date.now() >= at + LATE_MS && putting !== a.p_secret;
      stopBusy.add(k);
      try {
        await rpc("live_stop", a, 15000);
        // (at: one stopped again meanwhile stays)
        ls.set("liveStops", stopsQ().flatMap((x) => (x.p_secret !== a.p_secret || x.at !== at ? [x] : last ? [] : [{ ...x, done: Date.now() }])));
      } catch {} finally { stopBusy.delete(k); }
    }));
    clearTimeout(stopT);
    const left = stopsQ();
    if (left.length) stopT = setTimeout(flushStops, Math.max(1000, Math.min(...left.map((x) => (stopDue(x) ? POLL_MS : x.at + LATE_MS - Date.now())))));
  }
  window.addEventListener("online", flushStops);
  setTimeout(flushStops, 3000);
  if (me) { startGps(); nativeLive(); }
  // Battery saver (a group ride): sends every 30 s instead of 15 s; the no-signal sharing follows it (nearby.js).
  function saver(on) {
    if (!me) return;
    me.saver = !!on; ls.set("liveShare", me);
    nativeLive();
    if (window.tfNearby && window.tfNearby.saver) try { window.tfNearby.saver(me.saver); } catch {}
  }
  // A meeting spot shared with the group: where you are now, sent at once to everyone (and over the no-signal sharing).
  function setMeet(on) {
    if (!me) return;
    const here = on ? hereNow() : null;
    if (on && !here) { sendErr = "Your location isn't known yet, so no meeting spot was shared."; render(); return; }
    me.meet = here ? { lat: +here.lat.toFixed(5), lon: +here.lon.toFixed(5), at: Date.now() } : null;
    ls.set("liveShare", me); meetDirty = true;
    if (window.tfNearby && window.tfNearby.regroup && here) try { window.tfNearby.regroup(me.meet.lat, me.meet.lon); } catch {}
    else if (window.tfNearby && window.tfNearby.unmeet && !here) try { window.tfNearby.unmeet(); } catch {}   // taken back reaches Bluetooth too (G4)
    send(true); draw(); render();
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { if (me) send(true); poll(); } });

  // ---------- the people I can see ----------
  // groups: [{ grp, at }] links I opened (and my own group); dropped a day after the last time I looked
  let groups = (ls.get("liveGroups", []) || []).filter((g) => g && CODE_RE.test(g.grp) && Date.now() - g.at < 24 * 3600000);
  // own: the group this phone started (Start a group ride), so a friend's link is the one offered to join.
  function addGroup(grp, own) {
    const old = groups.find((g) => g.grp === grp);
    groups = groups.filter((g) => g.grp !== grp);
    groups.unshift({ grp, at: Date.now(), ...(own || (old && old.own) ? { own: true } : {}) });
    groups = groups.slice(0, 5);
    ls.set("liveGroups", groups);
  }
  function dropGroup(grp) { groups = groups.filter((g) => g.grp !== grp); ls.set("liveGroups", groups); people = people.filter((p) => p.grp !== grp); draw(); render(); }
  let people = [];   // [{ grp, id, name, sport, lat, lon, acc, due, until, track, updated_at }]
  // Riders heard with no signal (nearby.js: phone to phone, radio or satellite, window.tfNearby.riders(): { id, name, lat,
  // lon, at (ms), via, grp }) are drawn and listed with the rest. The same rider from the server and from nearby.js
  // shows once, at the newest of the two.
  function shown() {
    const N = window.tfNearby && window.tfNearby.riders ? (() => { try { return window.tfNearby.riders() || []; } catch { return []; } })() : [];
    if (!N.length) return people;
    const out = people.map((p) => ({ ...p })), byId = new Map(out.map((p) => [p.id, p]));
    for (const r of N) {
      if (!r || !r.id || !isFinite(r.lat) || !isFinite(r.lon) || (me && r.id === me.id)) continue;
      const at = new Date(+r.at || 0).toISOString(), p = byId.get(r.id);
      // Its track's times in seconds, as the server's; its battery and meeting spot when it has them.
      const more = { via: r.via, near: true, ...(Array.isArray(r.track) && r.track.length ? { track: r.track.filter((q) => Array.isArray(q) && isFinite(q[0]) && isFinite(q[1])).map((q) => [q[0], q[1], Math.round((+q[2] || 0) / 1000)]) } : {}),
        ...(r.battery != null && isFinite(r.battery) ? { battery: r.battery, battery_at: at } : {}), ...(r.meet && isFinite(r.meet.lat) && isFinite(r.meet.lon) ? { meet: r.meet } : {}) };
      if (p) {
        if (Date.parse(at) <= Date.parse(p.updated_at)) continue;
        // Newer than the server's: its position, and its track points after the server's last one (one line, no gap).
        const last = p.track && p.track.length ? +p.track[p.track.length - 1][2] || 0 : 0;
        const track = (p.track || []).concat((more.track || []).filter((q) => q[2] > last));
        if (p.meet && more.meet && +p.meet.at >= +more.meet.at) delete more.meet;
        Object.assign(p, { lat: r.lat, lon: r.lon, updated_at: at }, more, { track });
      }
      else { const q = { grp: String(r.grp || ""), id: String(r.id), name: r.name || "", sport: "moto", lat: r.lat, lon: r.lon, track: [], updated_at: at, ...more }; out.push(q); byId.set(q.id, q); }
    }
    return out;
  }
  window.addEventListener("tf:nearby", () => { const n = groups.length; syncGroups(); if (!n && groups.length) poll(); draw(); });   // a Bluetooth group started now is polled too
  let pollT = 0, polling = false;
  // Groups another script added (nearby.js's Group with no signal writes the same list): read again before each use,
  // or a Bluetooth group started after the page opened was never polled nor offered (ADV bug hunt G3, 2026-12-17).
  function syncGroups() {
    try {
      const all = (ls.get("liveGroups", []) || []).filter((g) => g && CODE_RE.test(g.grp) && Date.now() - g.at < 24 * 3600000);
      // (new ones first, as stored: a sixth group must not cut the one just added)
      groups = [...all.filter((g) => !groups.some((x) => x.grp === g.grp)), ...groups].slice(0, 5);
    } catch {}   // before the list is set up (page still opening)
  }
  async function poll() {
    // Its time ran out with no new position since: it ends here too, not only at the next send (ADV bug hunt V20, 2026-12-25).
    if (me && Date.now() > me.until) { stop(true); return; }
    syncGroups();
    clearTimeout(pollT);
    if (!groups.length) { people = []; draw(); return; }
    if (document.visibilityState !== "visible" || polling) { pollT = setTimeout(poll, POLL_MS); return; }
    polling = true;
    const got = [];
    await Promise.all(groups.map(async (g) => {
      try { const rows = await rpc("live_get", { p_grp: g.grp }); (rows || []).forEach((r) => got.push({ ...r, grp: g.grp })); g.ok = true; g.err = ""; }
      catch (e) { g.err = e.message; people.filter((p) => p.grp === g.grp).forEach((p) => got.push(p)); }
    }));
    polling = false;
    // My own row's meeting spot time is the server's clock, as everyone else's (ADV bug hunt T19: my phone's clock
    // was compared with the server's, so a phone a few minutes off picked the wrong spot as the newest).
    // Only from a good answer for my group (an error keeps the last one); a spot just sent stays the newest until then.
    const myG = me && groups.find((g) => g.grp === me.grp);
    if (myG && !myG.err) { const mine = got.find((p) => p.grp === me.grp && p.id === me.id); myMeetAt = mine && mine.meet && isFinite(+mine.meet.at) ? +mine.meet.at : null; }
    if (groups.some((g) => !g.err) && stopsQ().length) flushStops();
    people = got.filter((p) => !(me && p.grp === me.grp && p.id === me.id));
    draw(); render();
    pollT = setTimeout(poll, POLL_MS);
  }

  // ---------- on the map ----------
  map.createPane("livePane").style.zIndex = 655;   // over the trails and other pins
  const layer = L.layerGroup().addTo(map);
  const COLOURS = ["#1c7ed6", "#e8590c", "#7048e8", "#0ca678", "#d6336c", "#f59f00", "#1098ad", "#5c940d"];
  const colourOf = (id) => COLOURS[[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % COLOURS.length];
  const ago = (t) => { const m = Math.round((Date.now() - Date.parse(t)) / 60000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ${m % 60} min ago`; };
  const clock = (ms) => new Date(ms).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit" });
  const late = (p) => p.due && Date.parse(p.due) < Date.now();
  // How far a rider is from you in a straight line: from your last location fix (none older than 10 minutes), else
  // from the map's blue dot (it may have had its fix before this file loaded).
  const fixAge = () => (lastFix ? Date.now() - (lastFix.timestamp || 0) : Infinity);
  function hereNow() {
    if (lastFix && fixAge() < STALE_MS) return { lat: lastFix.coords.latitude, lon: lastFix.coords.longitude };
    const y = window.tfYouNow ? window.tfYouNow() : null;
    return y && isFinite(y.lat) && isFinite(y.lon) ? y : null;
  }
  function awayOf(p) {
    const me0 = hereNow();
    if (!me0 || !isFinite(p.lat) || !isFinite(p.lon)) return null;
    const R = 6371, r = Math.PI / 180, a = me0.lat * r, b = p.lat * r, dl = (p.lon - me0.lon) * r;
    const h = Math.sin((b - a) / 2) ** 2 + Math.cos(a) * Math.cos(b) * Math.sin(dl / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  // A group ride's riders: those with no contact first (easy to see), then nearest first.
  const byNear = (a, b) => (lost(b.p) - lost(a.p)) || ((a.km == null ? 1e9 : a.km) - (b.km == null ? 1e9 : b.km));
  const awayText = (km) => (km == null ? "" : km < 0.95 ? `${Math.max(1, Math.round(km * 10)) * 100} m away` : `${km < 10 ? Math.round(km * 10) / 10 : Math.round(km)} km away`);
  // Which way a rider is from you, on the compass (8 points): "1.2 km NE".
  function dirOf(p) {
    const h = hereNow();
    if (!h) return "";
    const r = Math.PI / 180, y = Math.sin((p.lon - h.lon) * r) * Math.cos(p.lat * r),
      x = Math.cos(h.lat * r) * Math.sin(p.lat * r) - Math.sin(h.lat * r) * Math.cos(p.lat * r) * Math.cos((p.lon - h.lon) * r);
    return ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(((Math.atan2(y, x) / r + 360) % 360) / 45) % 8];
  }
  const whereText = (p, km) => (km == null ? "" : km < 0.05 ? "With you" : `${awayText(km)} ${dirOf(p)}`.trim());
  // Minutes a rider has stayed within 50 m while their phone kept sending (their track, the last hour), from 10 minutes
  // on; else 0. A fact on their tag and a short note once, never a call to do anything.
  const STOP_MIN = 10;
  function stoppedSince(p) {
    const tr = p.track || [];
    if (tr.length < 2 || lost(p)) return 0;
    const near = (q) => { const R = 6371000, r = Math.PI / 180, dy = (q[0] - p.lat) * r, dx = (q[1] - p.lon) * r * Math.cos(p.lat * r); return R * Math.hypot(dx, dy) < 50; };
    let since = null;
    for (let i = tr.length - 1; i >= 0; i--) { if (!near(tr[i])) break; since = tr[i][2]; }
    return since > 0 ? since : 0;
  }
  function stoppedMin(p) {
    const since = stoppedSince(p), m = since ? Math.floor((Date.now() / 1000 - since) / 60) : 0;
    return m >= STOP_MIN ? m : 0;
  }
  // How the newest position came when it wasn't over the internet (nearby.js): phone to phone, radio or satellite.
  const viaText = (p) => (p.near ? ({ phone: "Via Bluetooth", radio: "Via radio", satellite: "Via satellite" }[p.via] || "") : "");
  // The server keeps an hour of track: a stop that reaches its oldest point says "over 1 h", not a time that stops growing.
  const stopText = (m) => (m >= 59 ? "Stopped over 1 h" : `Stopped ${m} min`);
  // Their phone's battery, when it was read in the last 30 minutes (the app reads it while it is open).
  const batteryOf = (p) => (p.battery != null && p.battery_at && Date.now() - Date.parse(p.battery_at) < 30 * 60000 ? `Battery ${p.battery}%` : "");
  const stale = (p) => Date.now() - Date.parse(p.updated_at) > STALE_MS;
  // A group ride: a rider whose phone hasn't been heard from for 3 minutes (it sends every 15 to 20 s) shows in red,
  // their dot left where they were last heard from (alex 2026-12-07: "easy to see if the connection is lost between
  // rider like the tag shows red"). The same 3 minutes as the no-signal sharing (nearby.js).
  const LOST_MS = 3 * 60000;
  const lost = (p) => ride() && Date.now() - Date.parse(p.updated_at) > LOST_MS;
  const lostText = (p) => `No contact for ${ago(p.updated_at).replace(" ago", "")}`;
  // Each dot shows the person's initials (alex 2026-12-07: "make your friends tag their initials so you can differentiate
  // every friend if you are more than 2"): "Alex Dufresne" AD, "Sam" S; two people with the same initials get the first
  // two letters of their first name instead (Sam Lee, Steve Lavoie: Sa, St). Worked out for everyone shown, at each draw.
  let inits = new Map();
  const wordsOf = (n) => String(n || "").trim().split(/[\s.-]+/).filter(Boolean);
  const initialsOf = (n) => { const w = wordsOf(n); return (w.length > 1 ? w[0].charAt(0) + w[w.length - 1].charAt(0) : (w[0] || "?").charAt(0)).toUpperCase(); };
  function setInits(all) {
    const first = all.map((p) => [p, initialsOf(p.name)]), count = new Map();
    first.forEach(([, i]) => count.set(i, (count.get(i) || 0) + 1));
    inits = new Map(first.map(([p, i]) => {
      if (count.get(i) < 2) return [p.id, i];
      const w0 = wordsOf(p.name)[0] || "?";
      return [p.id, (w0.charAt(0).toUpperCase() + w0.charAt(1).toLowerCase()).trim()];
    }));
  }
  function pinHtml(p) {
    const i = inits.get(p.id) || initialsOf(p.name);
    return `<div class="lv-pin${i.length > 1 ? " two" : ""}${late(p) ? " late" : lost(p) ? " lost" : stale(p) ? " stale" : ""}" style="background:${colourOf(p.id)}">${esc(i)}</div>`;
  }
  function statusOf(p) {
    const bits = [lost(p) ? `<span class="late">${lostText(p)}</span>` : `seen ${ago(p.updated_at)}`], km = ride() && !lost(p) ? awayOf(p) : null;
    if (km != null) bits.unshift(whereText(p, km));
    if (ride() && stoppedMin(p)) bits.push(stopText(stoppedMin(p)));
    if (ride() && batteryOf(p)) bits.push(batteryOf(p));
    if (viaText(p)) bits.push(viaText(p));
    if (p.speed != null && p.speed > 1.5 && !stale(p)) bits.push(`${Math.round(p.speed * 3.6)} km/h`);
    if (p.due) bits.push(late(p) ? `<span class="late">${ago(p.due) === "just now" ? "overdue" : `overdue by ${ago(p.due).replace(" ago", "")}`}</span>` : `back by ${clock(Date.parse(p.due))}`);
    return bits.join(" · ");
  }
  function draw() {
    layer.clearLayers();
    const all = shown();
    setInits(all);
    all.forEach((p) => {
      const col = colourOf(p.id), tr = (p.track || []).map((q) => [q[0], q[1]]);
      if (tr.length > 1) L.polyline(tr, { pane: "livePane", color: col, weight: 4, opacity: 0.75, dashArray: "1 7", lineCap: "round", interactive: false }).addTo(layer);
      L.marker([p.lat, p.lon], { pane: "livePane", icon: L.divIcon({ className: "", html: pinHtml(p), iconSize: [30, 30], iconAnchor: [15, 15] }), keyboard: false })
        .bindTooltip(esc(p.name || "Someone"), { permanent: true, direction: "top", offset: [0, -14], className: lost(p) ? "lv-name lost" : "lv-name" })
        .on("click", () => open())
        .addTo(layer);
    });
    // The group's meeting spot: the newest one shared, by anyone in it (you too).
    const spot = meetOf(all);
    if (spot) {
      const who = spot.mine ? "you" : spot.name || "a rider";
      L.marker([spot.lat, spot.lon], { pane: "livePane", title: t(`Meeting spot, shared by ${who}`), icon: L.divIcon({ className: "", html: `<div class="lv-meet">${window.tfLine ? window.tfLine("📍", 18) : ""}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] }), keyboard: false })
        .bindTooltip(esc(t("Meeting spot")), { permanent: true, direction: "top", offset: [0, -14], className: "lv-name" })
        .on("click", () => open())
        .addTo(layer);
    }
    headsUp(all, spot);
    bar();
  }
  function meetOf(all) {
    // Mine: just moved and not sent yet = the newest; sent = the server's time for it.
    let best = me && me.meet ? { ...me.meet, at: meetDirty ? Infinity : myMeetAt || me.meet.at, mine: true } : null;
    for (const p of all) if (p.meet && typeof p.meet.lat === "number" && typeof p.meet.lon === "number" && isFinite(p.meet.lat) && isFinite(p.meet.lon) && (!best || +p.meet.at > +best.at)) best = { lat: +p.meet.lat, lon: +p.meet.lon, at: +p.meet.at || 0, name: p.name };
    return best;
  }
  // A short note, once each, in a group ride: a meeting spot someone else shared, and a rider who has stayed in one
  // place 10 minutes while their phone kept sending. Facts only.
  const told = new Set();
  function headsUp(all, spot) {
    if (!ride() || !window.tfToast) return;
    const say = (k, msg) => { if (told.has(k)) return; told.add(k); window.tfToast(t(msg)); };
    if (spot && !spot.mine && Date.now() - spot.at < 60 * 60000) say(`m${spot.at}`, `${spot.name || "A rider"} shared a meeting spot`);
    for (const p of all) {
      const m = stoppedMin(p);
      // Once per stop: the key is the rider, cleared when they move again (the start of a stop shifts as its oldest
      // track points leave the last hour, so it can't be in the key).
      if (m) say(`s${p.id}`, `${p.name || "A rider"} has not moved for ${STOP_MIN} min`);
      else told.delete(`s${p.id}`);
    }
  }
  function showAll() {
    const all = shown();
    if (!all.length) return;
    const b = L.latLngBounds(all.map((p) => [p.lat, p.lon]));
    const here = ride() ? hereNow() : null;
    if (here) b.extend([here.lat, here.lon]);   // a group ride: you too
    if (all.length === 1 && b.getNorthEast().equals(b.getSouthWest())) map.setView(b.getCenter(), Math.max(map.getZoom(), 14));
    else map.fitBounds(b.pad(0.3), { maxZoom: 15 });
  }

  // ---------- the group ride bar (Adventure moto) ----------
  // Over the map while you share a group ride or see one: each rider, nearest first, with how far they are and when
  // their phone last sent. Made once, filled again after each look at the group (every 15 s) and each location fix.
  let barEl = null, barKey = "";
  const t = (s) => (window.tfLang && window.tfLang.t ? window.tfLang.t(s) : s);
  function bar() {
    const all = shown(), show = ride() && (all.length > 0 || !!me);
    if (!show) { if (barEl && !barEl.hidden) { barEl.hidden = true; barKey = ""; } return; }
    if (!barEl) {
      barEl = document.createElement("div");
      barEl.className = "lv-bar"; barEl.hidden = true; barEl.setAttribute("role", "group"); barEl.setAttribute("aria-label", "Group ride");
      barEl.addEventListener("click", (e) => {
        const b = e.target.closest("button");
        if (!b) return;
        if (b.dataset.a === "open") open();
        else if (b.dataset.a === "all") showAll();
        else if (b.dataset.go) { const [grp, id] = b.dataset.go.split("|"), p = shown().find((x) => x.grp === grp && x.id === id); if (p) map.setView([p.lat, p.lon], Math.max(map.getZoom(), 14)); }
      });
      // A drag on the riders' row scrolls it, not the map below.
      if (L.DomEvent) { L.DomEvent.disableClickPropagation(barEl); L.DomEvent.disableScrollPropagation(barEl); }
      map.getContainer().parentElement.append(barEl);
    }
    const list = all.map((p) => ({ p, km: awayOf(p) })).sort(byNear);
    const icon = window.tfLine ? window.tfLine("👥", 18) : "";
    const chips = list.map(({ p, km }) => `<button type="button" class="lv-chip${lost(p) || late(p) ? " lost" : ""}" data-go="${esc(p.grp)}|${esc(p.id)}">${pinHtml(p)}<span><b>${esc(p.name || "Someone")}</b><small>${
      lost(p) ? `<span class="late">${esc(t(lostText(p)))}</span>` : late(p) ? `<span class="late">${esc(t("Overdue"))}</span>`
        : [km != null ? whereText(p, km) : `seen ${ago(p.updated_at)}`, stoppedMin(p) ? stopText(stoppedMin(p)) : "", batteryOf(p), viaText(p)].filter(Boolean).map((x) => esc(t(x))).join(" · ")}</small></span></button>`).join("");
    const h = `<button type="button" class="lv-head" data-a="open" aria-label="${esc(t("Group ride"))}: ${list.length + (me ? 1 : 0)}">${icon}<span>${list.length + (me ? 1 : 0)}</span></button>
      <div class="lv-chips">${list.length ? `${list.length > 1 || hereNow() ? `<button type="button" class="lv-chip lv-every" data-a="all">${esc(t("Everyone"))}</button>` : ""}${chips}`
        : `<span class="lv-wait">${esc(t("Waiting for riders to join"))}</span>`}</div>`;
    if (h !== barKey) { const sc = barEl.querySelector(".lv-chips"), x = sc ? sc.scrollLeft : 0; barEl.innerHTML = h; barKey = h; const n = barEl.querySelector(".lv-chips"); if (n) n.scrollLeft = x; }
    barEl.hidden = false;
  }
  window.addEventListener("tf:sport", () => setTimeout(bar, 0));
  // Distances follow your own location, at most every 5 s.
  let barFix = 0;
  window.addEventListener("tf:you", () => { if (barEl && !barEl.hidden && Date.now() - barFix > 5000) { barFix = Date.now(); bar(); } });

  // ---------- the dialog ----------
  let dlg = null;
  function open() {
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.className = "live";
      dlg.addEventListener("click", onClick);
      dlg.addEventListener("change", (e) => { if (e.target && e.target.id === "lvSaver") saver(e.target.checked); else if (e.target && /^(lvDue|lvHours)$/.test(e.target.id)) pastDue(); });
      dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
      document.body.append(dlg);
    }
    render(true);
    if (!dlg.open) dlg.showModal();
    poll();
  }
  // A share that stops before the "Back by" time never shows "Overdue": the dot is gone by then (alarms test 2027-01-02:
  // back in 8 h, sharing for 4). Stop sharing after goes up to the first choice past it, on the screen.
  function pastDue() {
    const due = dlg.querySelector("#lvDue"), hrs = dlg.querySelector("#lvHours");
    if (!due || !hrs || !+due.value || +hrs.value * 60 > +due.value) return;
    const o = [...hrs.options].find((x) => +x.value * 60 > +due.value);
    if (!o) return;
    hrs.value = o.value;
    if (window.tfToast) window.tfToast(t("Sharing now lasts past your Back by time, so they can see Overdue."));
  }
  function peopleHtml() {
    const all = shown();
    if (!all.length) return groups.length ? `<h3>${ride() ? "Riders" : "On the map"}</h3><p class="lv-note">Nobody else is sharing in ${groups.length > 1 ? "these groups" : "this group"} right now.</p>` : "";
    const list = ride() ? all.map((p) => ({ p, km: awayOf(p) })).sort(byNear).map((x) => x.p) : all;
    return `<h3>${ride() ? "Riders" : "On the map"}</h3><ul>${list.map((p) => `<li><button type="button" data-go="${esc(p.grp)}|${esc(p.id)}">${pinHtml(p)}<span><b>${esc(p.name || "Someone")}</b>${p.sport && SPORT_WORD[p.sport] && !ride() ? ` <small style="display:inline">${SPORT_WORD[p.sport]}</small>` : ""}<small>${statusOf(p)}</small></span></button></li>`).join("")}</ul>`;
  }
  // A full redraw while typing the name or picking a time would be annoying: the status waits until then.
  function render(full) {
    syncGroups();
    if (!dlg || !dlg.open && !full) return;
    if (!full && document.activeElement && document.activeElement.closest && document.activeElement.closest("dialog.live select, dialog.live input:not([type=checkbox])")) return;
    // A friend's group with riders in it, else a friend's link opened in the last 2 hours (ADV bug hunt T2: a link opened while
    // nobody was sending had no Join button, so a rider could only start a group of their own).
    const friendGrp = !me && (groups.find((g) => people.some((p) => p.grp === g.grp)) || groups.find((g) => !g.own && g.grp !== lastOwn && Date.now() - g.at < 2 * 3600000));
    const R = ride();
    let h = `<button type="button" class="lv-x" data-a="close" aria-label="Close">✕</button><h2>${R ? "Group ride" : "Live location"}</h2>`;
    if (me) {
      const sent = lastSent ? `last sent ${ago(new Date(lastSent).toISOString())}` : "waiting for your location…";
      h += `<p class="lv-on">Sharing your location</p>
        <p class="lv-note">Since ${clock(me.since)}, ${sent}${/…$/.test(sent) ? "" : "."} Stops by itself at ${clock(me.until).replace(/\.$/, "")}${me.due ? `. Back by ${clock(me.due).replace(/\.$/, "")}` : ""}.</p>
        ${sendErr ? `<p class="lv-err">${esc(sendErr)}</p>` : ""}
        <p>${R ? "Send this link to your group. Each rider who opens it and taps Join the group ride shows on the map too." : "Send this link to the people who should see you:"}</p>
        <div class="lv-row"><button type="button" class="lv-btn" data-a="send">↗ Send the link</button><button type="button" class="lv-btn" data-a="copy">Copy</button></div>
        <p class="lv-link">${esc(linkOf(me.grp))}</p>
        ${NATIVE && window.tfNearby ? `<p class="lv-note">Also shares over Bluetooth with your group nearby, for places with no signal, until the time below.</p>` : ""}
        <p class="lv-note">${NATIVE ? "It keeps sending with the phone locked." : "It sends while Trail Finder is open on your screen. In the iPhone and Android apps it keeps sending with the phone locked."}</p>
        ${peopleHtml()}
        ${R ? `<h3>Meeting spot</h3>${me.meet ? `<p class="lv-note">You shared one at ${clock(me.meet.at).replace(/\.$/, "")}. It shows on everyone's map in the group.</p>
          <div class="lv-row"><button type="button" class="lv-btn" data-a="meet">Move it to where you are</button><button type="button" class="lv-btn" data-a="meet-clear">Take it off</button></div>`
          : `<p class="lv-note">Shows on everyone's map in the group, with a short note.</p><button type="button" class="lv-btn" style="width:100%" data-a="meet">Share a meeting spot where you are</button>`}
          <label class="lv-check"><input type="checkbox" id="lvSaver"${me.saver ? " checked" : ""}> Battery saver: sends your location less often (every 30 s)</label>${nearbyBtn()}` : ""}
        <button type="button" class="lv-btn lv-stop" data-a="stop">Stop sharing</button>`;
    } else {
      const name = ls.get("liveName", "") || (window.tfAccount && window.tfAccount.name ? window.tfAccount.name() : "");   // the account name (Settings → Your name) when none typed yet
      h += `${R ? "<p>Every rider in your group on one map, with how far each one is from you. Start the ride and send the link: each rider who taps Join the group ride shows on the map too. Only people with the link see the group, and only while they share.</p>"
          : "<p>Friends and family see where you are on a map, from a link you send them. They don't need the app. Only people with the link can see you, and only while you share.</p>"}<p>It needs signal and isn't an emergency service.</p>
        ${peopleHtml()}
        <label for="lvName">Your name</label><input id="lvName" maxlength="40" autocomplete="given-name" placeholder="What they'll see on the map" value="${esc(name)}">
        <div class="lv-row"><div><label for="lvDue">Back by</label><select id="lvDue"><option value="0">Not set</option>${[60, 120, 180, 240, 360, 480].map((m) => `<option value="${m}">${clock(Date.now() + m * 60000)} (${m / 60} h)</option>`).join("")}</select></div>
        <div><label for="lvHours">Stop sharing after</label><select id="lvHours"><option value="2">2 hours</option><option value="4">4 hours</option><option value="8">8 hours</option><option value="12" selected>12 hours</option><option value="24">All day (24 h)</option></select></div></div>
        <p class="lv-note">With a "Back by" time, they see "Overdue" in red if you're not back.</p>
        ${friendGrp ? `<button type="button" class="lv-go" data-a="start" data-grp="${esc(friendGrp.grp)}">${R ? "Join the group ride" : "📡 Share mine with them too"}</button><button type="button" class="lv-btn" style="width:100%;margin-top:8px" data-a="start" data-own="1">${R ? "Start my own group ride" : "Start my own share"}</button>`
          : `<button type="button" class="lv-go" data-a="start">${R ? "Start a group ride" : "📡 Start sharing"}</button>`}
        ${R ? nearbyBtn() : ""}
        ${groups.length ? `<p class="lv-note" style="margin-top:12px"><button type="button" class="lv-btn" data-a="forget">Stop showing friends' locations</button></p>` : ""}`;
    }
    const keep = dlg.querySelector("#lvName"), kept = keep ? keep.value : null, focus = document.activeElement === keep;
    dlg.innerHTML = h;
    if (kept != null && dlg.querySelector("#lvName")) { dlg.querySelector("#lvName").value = kept; if (focus) dlg.querySelector("#lvName").focus(); }
  }
  // The no-signal group (nearby.js), when this page has it.
  const nearbyBtn = () => (window.tfNearby && window.tfNearby.open ? `<button type="button" class="lv-btn" style="width:100%;margin-top:12px" data-a="nearby">Group with no signal</button>` : "");
  function onClick(e) {
    const b = e.target.closest("button");
    if (!b) return;
    const a = b.dataset.a;
    if (a === "close") dlg.close();
    else if (a === "start") {
      if (!navigator.geolocation) { sendErr = "This browser can't share its location."; return; }
      // a group ride takes the Bluetooth group's code; a private share or "Start my own" never does (review, 2026-12-17)
      start({ name: dlg.querySelector("#lvName").value, dueMin: +dlg.querySelector("#lvDue").value, hours: +dlg.querySelector("#lvHours").value, grp: b.dataset.grp, bt: ride() && !b.dataset.own });
      render(true);
    } else if (a === "stop") stop();
    else if (a === "meet") setMeet(true);
    else if (a === "nearby") { dlg.close(); try { window.tfNearby.open(); } catch {} }
    else if (a === "meet-clear") setMeet(false);
    else if (a === "send" && me) {
      const word = SPORT_WORD[sportNow()];
      const inLang = (s) => (window.tfLang && window.tfLang.t ? window.tfLang.t(s) : s);   // the friend reads it in the app's language
      if (window.tfShare) window.tfShare(ride() ? { title: inLang("Group ride"), text: inLang(`${me.name}'s group ride: see every rider on one map, and tap Join the group ride to show on it too:`), url: linkOf(me.grp) }
        : { title: inLang("My live location"), text: inLang(`${me.name} is ${word}. See where I am${me.due ? `, back by ${clock(me.due)}${window.tfTzWord && window.tfTzWord() ? ` (${window.tfTzWord()})` : ""}` : ""}:`), url: linkOf(me.grp) });
    } else if (a === "copy" && me) {
      const done = () => window.tfToast && window.tfToast("Link copied");
      if (navigator.clipboard) navigator.clipboard.writeText(linkOf(me.grp)).then(done, () => {});
    } else if (a === "forget") { groups.slice().forEach((g) => dropGroup(g.grp)); }
    else if (b.dataset.go) {
      const [grp, id] = b.dataset.go.split("|"), p = shown().find((x) => x.grp === grp && x.id === id);
      if (p) { dlg.close(); map.setView([p.lat, p.lon], Math.max(map.getZoom(), 15)); }
    }
  }

  // ---------- the cards on the Ride and More pages (index.html hubHtml) ----------
  function syncCards() {
    document.querySelectorAll('.hub-card[data-hub="live"]').forEach((c) => {
      const s = c.querySelector("small"), more = /^Live/.test(c.querySelector("b").textContent);
      if (s) s.textContent = me ? "On now: tap to send the link or stop" : more ? "Share where you are, or see friends who share" : ride() ? "Every rider in your group on one map" : "Friends and family see where you are";
    });
  }

  // ---------- a link someone sent: #live=<code> ----------
  function fromHash() {
    const m = location.hash.match(/^#live=([A-Za-z0-9_-]{12,40})$/);
    if (!m) return;
    history.replaceState(null, "", location.pathname + location.search);
    addGroup(m[1]);
    rpc("live_get", { p_grp: m[1] }).then((rows) => {
      people = people.filter((p) => p.grp !== m[1]).concat((rows || []).map((r) => ({ ...r, grp: m[1] }))).filter((p) => !(me && p.grp === me.grp && p.id === me.id));
      draw();
      if (rows && rows.length) { showAll(); if (window.tfToast) window.tfToast(rows.length === 1 ? `Showing ${rows[0].name || "their"} live location` : `Showing ${rows.length} people's live locations`); }
      else open();
      poll();
    }, (e) => { if (window.tfToast) window.tfToast(`Couldn't load the live location: ${(window.tfErrText ? window.tfErrText(e) : e.message)}.`); });
  }
  window.addEventListener("hashchange", fromHash);
  setTimeout(fromHash, 800);   // after the map has its first view
  if (groups.length) setTimeout(poll, 1500);

  window.tfLive = { open, sharing, showAll };
})();
