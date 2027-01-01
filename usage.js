// How people use Trail Finder, so alex can see what people really do and make the app more practical.
// The iPhone app, the Android app and the website (alex 2026-11-17: the website and Android too, the same way), only
// after this device says Share (alex 2026-11-29: off until a yes). Sends, in batches: page opens, the sport,
// taps on buttons (their id, or a short button label), errors, how long each visit lasted, what is typed in the search
// boxes and Ask (and how many results came back), how long the page, map and 3D take to load, restarts after a
// crash, and the named area the map shows (a zone like "Whistler" or a province, never a point). Each phone is the
// random device code from visitors.js (tf:device): no name, email, location, photo or other typed text is sent.
// Read on usage.html by accounts listed in tf_admins. See supabase/usage.sql.
(() => {
  if (window.tfFramed) return;   // a page over the map (page-over.js): the map page logs for it (tfUseWatch below)
  const C = window.Capacitor, acct = window.tfAccount;
  if (!acct || !acct.enabled) { window.tfUse = () => {}; window.tfUseQ = []; return; }
  // Tests send nothing (as visitors.js): test browsers on the live site (Playwright: navigator.webdriver), and the
  // Android app's own test on GitHub (android-app/test/phone-check.mjs), which opens the pull request's website from
  // the runner at http://10.0.2.2:8080 and restarts the app on purpose. Its restarts read as crashes and its slow
  // simulator as slow opens on the usage page (2026-11-19: 2 "crashes" and a 12 s "slow" that were only tests).
  // Also the side-by-side check (scripts/side-by-side/run.mjs, 2026-11-22): its iPhone simulator and Android emulator
  // open http://localhost:8080 and the app is closed and opened again on purpose, so every run sent "MTB · flat map"
  // crashes from a new device (25 that day, none a real person's). The real apps open https://trailfinderapp.ca.
  if (navigator.webdriver || (location.protocol === "http:" && /^(10\.0\.2\.2|localhost|127\.0\.0\.1)$/.test(location.hostname))) { window.tfUse = () => {}; window.tfUseQ = []; return; }
  // Where it runs: "ios", "android" or "web" (the website, phone or computer).
  const native = !!(C && C.isNativePlatform && C.isNativePlatform());
  const plat = native ? ((C.getPlatform && C.getPlatform()) || "ios") : "web";
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  // Off until this device says yes (alex 2026-11-29, legal check: Quebec's Law 25 wants the most private setting by
  // default). tf:useOn "1" = Share, tf:useOff "1" = Don't share, neither = not asked yet, which sends nothing. Asked
  // once (askLater below), and More → How the app is used changes it any time; Don't share drops what wasn't sent.
  let off = lsGet("tf:useOn") !== "1";
  window.tfUsage = {
    on: () => !off,
    chosen: () => lsGet("tf:useOn") === "1" || lsGet("tf:useOff") === "1",
    set(v) {
      off = !v;
      try {
        if (off) { localStorage.setItem("tf:useOff", "1"); localStorage.removeItem("tf:useOn"); localStorage.removeItem("tf:useQueue"); queue = []; }
        else { localStorage.setItem("tf:useOn", "1"); localStorage.removeItem("tf:useOff"); }
        // The first visit's steps, kept on this phone only until now (see firstVisit below): Share sends them with
        // the rest, Don't share deletes them.
        if (!off && first && first.e.length) { queue = queue.concat(first.e).slice(-MAX_QUEUE); localStorage.setItem("tf:useQueue", JSON.stringify(queue)); }
        localStorage.removeItem(FKEY); first = null;
      } catch {}
      document.dispatchEvent(new CustomEvent("tf:usage", { detail: { on: !off } }));
      if (off) { if (window.tfSentry && window.tfSentry.stop) window.tfSentry.stop(); } else sentryLoad();
    },
  };
  // Crash and slowness reports (sentry.js, Sentry in the EU, alex 2026-12-10): only on a device that said Share, loaded
  // 5 s after the page is ready and when the phone is idle, so opening is never slower. Don't share stops it at once;
  // a Share later in the same visit starts it at the next open.
  let sentryAsked = false;
  function sentryLoad() {
    if (sentryAsked || off) return;
    sentryAsked = true;
    const go = () => {
      if (off || window.tfSentry) return;
      const el = document.createElement("script"), t = window.tfVer && window.tfVer["sentry.js"];
      el.src = "sentry.js" + (t ? `?v=${t}` : ""); el.async = true;
      document.head.append(el);
    };
    setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(go, { timeout: 4000 }) : go()), 5000);
  }
  // The question, once, on the map page: never on the very first open (the terms, sport and location come first
  // there), and only when no other sheet is up. Share and Don't share look the same: neither is pushed.
  const askLater = () => {
    if (window.tfUsage.chosen() || !/(^|\/)(index\.html)?$/.test(location.pathname) || /[?&]nowelcome\b/.test(location.search)) return;
    if (!window.tfTerms || window.tfTerms.pending) return;
    let tries = 0;
    const show = () => {
      if (window.tfUsage.chosen()) return;
      if (document.querySelector("dialog[open]") || document.visibilityState !== "visible") { if (++tries < 12) setTimeout(show, 5000); return; }
      const d = document.createElement("dialog");
      d.className = "use-ok"; d.tabIndex = -1; d.setAttribute("aria-labelledby", "useOkH");
      d.innerHTML = `<h2 id="useOkH">Help make Trail Finder better?</h2>
        <p>Share which screens and buttons you use (your first visit included), what you type in search and Ask, and errors, so we can fix bugs and make the app easier to use.</p>
        <p class="use-ok-muted"><span>No name, email, location or photo is sent.</span> <span>Change it any time in You, How the app is used (☰ Menu on a computer).</span> <a href="privacy.html" target="_blank" rel="noopener">Privacy</a></p>
        <div class="use-ok-btns"><button type="button" data-use-ok="false">Don't share</button><button type="button" data-use-ok="true">Share</button></div>`;
      const st = document.createElement("style");
      st.textContent = "dialog.use-ok{border:0;border-radius:20px;background:var(--panel,#fff);color:var(--fg,#1d2420);padding:18px 18px 14px;width:min(420px,calc(100vw - 24px));box-sizing:border-box;box-shadow:0 14px 50px rgba(0,0,0,.4);font:inherit;font-size:15px;line-height:1.45}" +
        "dialog.use-ok::backdrop{background:rgba(6,16,10,.55)}dialog.use-ok:focus{outline:none}" +
        "dialog.use-ok h2{margin:0 0 8px;font-family:var(--font-display,system-ui);font-size:1.3rem;line-height:1.2}dialog.use-ok p{margin:0 0 10px}" +
        "dialog.use-ok .use-ok-muted{color:var(--muted,#5c6862);font-size:.88rem}dialog.use-ok .use-ok-muted a{color:inherit}" +
        "dialog.use-ok .use-ok-btns{display:flex;gap:10px;margin-top:14px}dialog.use-ok button{flex:1;min-height:48px;border-radius:14px;font:inherit;font-weight:700;border:1px solid var(--line,#d9dfda);background:var(--chip,transparent);color:inherit;cursor:pointer}";
      d.append(st);
      // Escape or back closes it unanswered: nothing is sent, and it isn't asked again until the app opens again.
      d.addEventListener("click", (e) => { const b = e.target.closest("[data-use-ok]"); if (!b) return; window.tfUsage.set(b.dataset.useOk === "true"); d.close(); d.remove(); });
      d.addEventListener("close", () => d.remove());
      document.body.append(d);
      d.showModal(); d.focus({ preventScroll: true });
    };
    setTimeout(show, 6000);
  };
  if (document.readyState === "complete") askLater(); else addEventListener("load", askLater, { once: true });
  if (document.readyState === "complete") sentryLoad(); else addEventListener("load", sentryLoad, { once: true });
  const rid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now());

  let device = lsGet("tf:device");
  if (!device) { device = rid(); lsSet("tf:device", device); }
  // One visit carries on across index.html and ride.html; a new one starts after 30 min away.
  const SESSION_GAP = 30 * 60e3;
  let session = lsGet("tf:useSession");
  if (!session || Date.now() - Number(lsGet("tf:useSeen") || 0) > SESSION_GAP) session = rid().slice(0, 12);
  lsSet("tf:useSession", session);
  const seen = () => lsSet("tf:useSeen", String(Date.now()));
  seen();

  const pageOf = (path) => (path.split("/").pop() || "index.html").replace(/\.html$/, "") || "index";
  let page = pageOf(location.pathname);
  // The iOS in the user agent is frozen (it reads 18.7 on iOS 26), so builds with the Device plugin send the real
  // version and the model code (e.g. "iOS 26.5 · iPhone17,1"): alex matches them to the TestFlight tester list.
  // The Android app sends "Android 15 · Pixel 8"; the website "Web · Safari on iPhone" (browser and system only).
  const ua = navigator.userAgent;
  const uaOs = ((ua.match(/OS (\d+[_\d]*) like Mac/) || [])[1] || "").replace(/_/g, ".");
  const webOs = () => {
    const sys = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? "iPad" : /Android/.test(ua) ? "Android"
      : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /CrOS/.test(ua) ? "Chromebook" : /Linux/.test(ua) ? "Linux" : "other";
    const br = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\/|FxiOS/.test(ua) ? "Firefox" : /Chrome\/|CriOS/.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "browser";
    return `Web · ${br} on ${sys}`;
  };
  const uaAndroid = (ua.match(/Android (\d+(?:\.\d+)*)/) || [])[1] || "";
  let os = plat === "web" ? webOs() : plat === "android" ? (uaAndroid ? `Android ${uaAndroid}` : "Android") : uaOs ? `iOS ${uaOs}` : "iOS";
  if (native) try {
    const Device = C.registerPlugin ? C.registerPlugin("Device") : (C.Plugins || {}).Device;
    const name = plat === "android" ? "Android" : "iOS";
    if (Device) Device.getInfo().then((i) => { if (i && i.osVersion) os = `${name} ${i.osVersion}${i.model ? ` · ${i.model}` : ""}`.slice(0, 40); }).catch(() => {});
  } catch {}
  const screenSize = `${Math.min(screen.width, screen.height)}x${Math.max(screen.width, screen.height)}`;

  // The app version (the shared ?v= tag), sent in the ms field of crashes and errors so the usage page can tell the
  // problems an update already fixed from the ones still happening (alex's Problems list, 2026-11-13). A crash is
  // seen when the app opens again, so it carries the version that was running before (tf:useVer), not the new one.
  // The page's window.tfAppV (scripts/stamp.mjs) since each file got its own ?v= tag (2026-11-30); the number in this
  // script's ?v= on older copies.
  const VER = Number(window.tfAppV) || Number(((document.currentScript && document.currentScript.src) || "").match(/[?&]v=(\d+)(?:&|$)/)?.[1]) || null;
  const PREV_VER = Number(lsGet("tf:useVer")) || VER;
  if (VER) lsSet("tf:useVer", String(VER));

  const QKEY = "tf:useQueue", MAX_QUEUE = 400, FKEY = "tf:useFirst";
  let first = null;
  let queue = [];
  try { queue = JSON.parse(lsGet(QKEY) || "[]"); } catch {}
  // Not shared on this device (not chosen yet, or Don't share): events an older copy kept while sharing was on by
  // default are dropped, so a later Share sends only what came after it.
  if (off) { queue = []; try { localStorage.removeItem(QKEY); } catch {} }
  // Taps saved by an older copy of this script before it was sent (an Account tap kept the email): cleaned here too.
  const oldTap = (w) => String(w).replace(/^\S*@\S*/, "Account");
  // A web viewer too old for the map (no Object.hasOwn: Chrome before 93, Safari before 15.4) gets index.html's update
  // note; MapLibre's errors there ("Script error." with no detail: 195 rows of 16-23 Nov 2026, all from
  // Google Play's review phones) and its restarts can't be fixed in the app, so they aren't sent. Visits still are.
  // Nothing personal is ever sent, whatever the caller passes (alex 2026-11-27: the Account button's label was the
  // signed-in person's email): an email, a phone number or a map point in any event becomes a plain word. The same
  // rule runs on the server (supabase/usage-scrub.sql) for copies of this script still cached on phones. Error
  // messages keep their numbers (times, sizes, versions), only emails go. Long text is cut first, so this stays quick.
  const scrub = (t, all = true, max = 400) => {
    t = String(t).slice(0, max).replace(/[\w.%+#-]+@[\w#-]+(?:\.[\w#-]+)+/g, "[email]");
    return !all ? t : t.replace(/-?\d{1,3}\.\d{3,}\s*[,; ]\s*-?\d{1,3}\.\d{3,}/g, "[point]")
      .replace(/-?\b\d{1,3}\.\d{4,}\b/g, "[point]")
      .replace(/\+?\d(?:[\s().-]*\d){8,14}/g, "[phone]");
  };
  const oldViewer = typeof Object.hasOwn !== "function";
  queue = queue.map((e) => (e && e.w ? { ...e, w: scrub(e.k === "tap" ? oldTap(e.w) : e.w, e.k !== "error").slice(0, 120) } : e));
  // The first visit (alex 2026-12-12, "measure how long new users take to get their first answer"): the sharing question
  // comes only after the first visit (Law 25: nothing is sent before a yes), so a new person's first minutes were never
  // seen. Its steps are kept on this phone only (tf:useFirst: the same scrubbed events, the first visit only, at most
  // 300, deleted after 30 days unanswered), sent only if the person later says Share, deleted at Don't share. The
  // question and privacy.html say so. tf:useT0 = when this device's first visit started, for the first answer below.
  const firstVisit = !!(window.tfWelcome && window.tfWelcome.pending) && !window.tfUsage.chosen();
  // Written at most every 2 s (and when the page is hidden), not on every tap: up to 300 events.
  let firstT = 0;
  const saveFirstNow = () => { clearTimeout(firstT); firstT = 0; if (first) lsSet(FKEY, JSON.stringify(first)); };
  const saveFirst = () => { if (!firstT) firstT = setTimeout(saveFirstNow, 2000); };
  addEventListener("pagehide", saveFirstNow);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") saveFirstNow(); });
  try { first = JSON.parse(lsGet(FKEY) || "null"); } catch { first = null; }
  if (!first && firstVisit) { first = { s: session, at: Date.now(), e: [] }; lsSet("tf:useT0", String(first.at)); }
  if (first && (window.tfUsage.chosen() || !(first.at > Date.now() - 30 * 864e5) || !Array.isArray(first.e))) { first = null; try { localStorage.removeItem(FKEY); } catch {} }
  // The first answer this device got (a trail card, a pin, a forecast, a list, a Today card): sent once, as a "view"
  // with the seconds since its first visit started, so the usage page's First minute table can tell how long it took.
  const ANSWER = /Map marker|^view=|^#trailGo$|^#detailBack$|in #skSpot\)|in #skDetail\)|^list:|in #peekQuick\)|^#nearBtn$|in #avCard\)|^#peekToday$|^#(sk|hn|fs|mt|hk)Now$|^#fwGo$/;
  const answered = (k, w) => {
    if (lsGet("tf:useFirstAns")) return;
    if (!((k === "view" && (w === "Trail card" || /^First answer card: /.test(String(w)))) || k === "pick" || (k === "tap" && ANSWER.test(String(w || ""))))) return;
    const t0 = Number(lsGet("tf:useT0") || 0);
    lsSet("tf:useFirstAns", "1");
    if (!t0) return;   // a device that used the app before this was measured
    add("view", `First answer: ${String(w).slice(0, 80)}${first && first.s === session ? "" : " (later visit)"}`, Math.round((Date.now() - t0) / 1000));
  };
  // A load time that ran while the app was off the screen says nothing: phones hold pages back there (alex's iPhone,
  // 2026-12-21: "Slow map: 18.5 s" in MTB, with the app put away 1 s after opening and back 13 s later). The page's own
  // times (FROM_0) count from the start of loading, the others back from now.
  const FROM_0 = new Set(["page", "html", "sw", "first", "dcl", "map", "full map"]);
  // tfAway: the same list, kept from the page's first line (index.html). The time up to this script counts too: a phone
  // can hold the page before any of its scripts ran (alex's iPhone 2026-12-31: "Slow page: 159.4 s").
  const away = window.tfAway || (document.visibilityState === "hidden" ? [[0, Infinity]] : []);   // [hidden at, back at]
  if (window.tfAwayBeat) window.tfAwayBeat();
  document.addEventListener("visibilitychange", () => {
    const now = performance.now(), last = away[away.length - 1];
    if (document.visibilityState === "hidden") { if (!last || last[1] !== Infinity) away.push([now, Infinity]); if (away.length > 20) away.splice(1, 1); }
    else if (last && last[1] === Infinity) last[1] = now;
  });
  const wasAway = (w, ms) => {
    const to = FROM_0.has(w) ? ms : performance.now(), from = to - ms;
    return away.some(([a, b]) => a < to && b > from);
  };
  // The page's own flat map finishing out of sight, under the phone's own map (native-map.js), is nobody's wait: that map's
  // own times are sent ("native"). alex's iPhone 2026-12-25: "Slow map: 48.7 s", with the phone's map shown since 4.8 s.
  // (It stops drawing there, so it can finish only once the phone's map closes: any time that ran past tfUnderAt is out.)
  const hiddenMap = (w, ms) => w === "map" && window.tfUnderAt > 0 && window.tfUnderAt < ms;
  const add = (k, w, ms) => {
    if (k === "speed" && hiddenMap(w, ms)) return;
    // ("sign-in check: ..." says how the person check ended (account.js): kept, only not reported as slow.)
    const gone = k === "speed" && w !== "ride battery" && wasAway(w, ms);
    if (gone && !/^sign-in check:/.test(w)) return;
    if (off) {
      if (!first || first.s !== session || first.e.length >= 300) return;
      if (k === "crash" || k === "error" || k === "speed") return;
      first.e.push({ s: session, t: new Date().toISOString(), p: page, k, w: w == null ? null : scrub(w, true).slice(0, 120), ms });
      saveFirst();
      answered(k, w);
      return;
    }
    if (oldViewer && (k === "error" || k === "crash")) return;
    if (k === "crash") ms = PREV_VER; else if (k === "error") ms = ms === PREV_VER ? ms : VER;
    // A load time over the 2-second rule also goes to Sentry, with where in the app it happened.
    else if (k === "speed" && ms > 2000 && w !== "ride battery" && !gone) window.tfSentry ? window.tfSentry.slow(w, ms) : (window.tfSlowQ = window.tfSlowQ || []).push([w, ms]);
    // The phone's crash records can hold the system's own message: cleaned fully, like every other event.
    queue.push({ s: session, t: new Date().toISOString(), p: page, k, w: w == null ? null : scrub(w, k !== "error" || /^Crash details/.test(w)).slice(0, 120), ms });
    if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE);
    lsSet(QKEY, JSON.stringify(queue));
    seen();
    answered(k, w);
  };

  // What the app itself reports (window.tfUse below): searches, results, picks, trail cards, load times, crashes, area.
  // A search is sent once the person stops typing (2.5 s), so "whis", "whistl", "whistler" count once; a pick in the
  // same box sends it at once. Typed GPS points are never sent, only "GPS point".
  const KINDS = new Set(["search", "result", "pick", "view", "speed", "crash", "area"]);
  const typing = new Map();   // box -> { q, n, timer }
  const boxOf = (w) => String(w).split(":")[0];
  const sendSearch = (box) => { const t = typing.get(box); if (!t) return; clearTimeout(t.timer); typing.delete(box); add("search", t.q, t.n); };
  let lastArea = null;
  window.tfUse = (kind, what, n) => {
    if (!KINDS.has(kind)) return;
    if (kind === "search") {
      const box = boxOf(what);
      let q = String(what).slice(box.length + 1).replace(/\s+/g, " ").trim();
      if (q.length < 2) return;
      // Words about suicide or self-harm are never written down (ask.js shows the 9-8-8 card), in any search box.
      if (window.tfCare && window.tfCare(q)) { const was = typing.get(box); if (was) clearTimeout(was.timer); typing.delete(box); return; }
      if (/-?\d{1,3}[.,]\d+/.test(q)) q = "GPS point";
      // Ask gets one call per question once it's answered (ask.js), so it goes at once. In a box still being typed in,
      // a new search that isn't the same words typed on (or backed up) sends the one before it, so it isn't lost.
      if (box === "Ask") { sendSearch(box); add("search", `${box}: ${q.slice(0, 60)}`, n == null ? null : Math.max(0, Math.round(n))); return; }
      const t = typing.get(box) || {};
      const was = t.q ? t.q.slice(box.length + 2).toLowerCase() : "", now = `${q.slice(0, 60)}`.toLowerCase();
      if (was && !now.startsWith(was) && !was.startsWith(now)) sendSearch(box);
      clearTimeout(t.timer);
      typing.set(box, { q: `${box}: ${q.slice(0, 60)}`, n: n == null ? null : Math.max(0, Math.round(n)), timer: setTimeout(() => sendSearch(box), 2500) });
      return;
    }
    if (kind === "pick") sendSearch(boxOf(what));
    if (kind === "area") { if (!what || what === lastArea) return; lastArea = what; }
    add(kind, what, n == null ? null : Math.max(0, Math.round(n)));
  };
  (window.tfUseQ || []).forEach((a) => window.tfUse(...a));
  window.tfUseQ = [];

  // Batch on its way that gets there even if the page goes (keepalive): 0 when none.
  let sending = false, onWay = 0;
  function flush() {
    if (off || sending || !queue.length || !navigator.onLine) return;
    const batch = queue.slice(0, 200);
    const body = JSON.stringify({ device, os, screen: screenSize, events: batch });
    const keep = body.length < 60000;   // browsers refuse a bigger one with keepalive
    sending = true;
    onWay = keep ? batch.length : 0;
    fetch(`${acct.url}/rest/v1/rpc/tf_use`, {
      method: "POST", keepalive: keep,
      headers: { "Content-Type": "application/json", apikey: acct.key, Authorization: `Bearer ${acct.key}` },
      body,
    }).then(async (res) => {
      // How the last send went (tf:useLast), shown on usage.html opened in this same browser, so a phone or browser
      // whose usage never arrives can be told apart from one that sent nothing (alex 2026-11-17).
      if (!res.ok) {
        const why = await res.text().catch(() => "");
        lsSet("tf:useLast", JSON.stringify({ t: Date.now(), ok: false, why: `${res.status} ${why}`.slice(0, 300), n: batch.length }));
        // A batch the server refuses (400: bad data) would be refused forever and hold back everything after it.
        if (res.status !== 400) return;
      } else lsSet("tf:useLast", JSON.stringify({ t: Date.now(), ok: true, n: batch.length }));
      queue = queue.slice(batch.length);
      lsSet(QKEY, JSON.stringify(queue));
    }).catch((e) => { lsSet("tf:useLast", JSON.stringify({ t: Date.now(), ok: false, why: String((e && e.message) || e).slice(0, 300), n: batch.length })); }).finally(() => { sending = false; onWay = 0; });
  }
  // The page is going: what is on its way is not kept for the next page, which sent it again (alex's test 2026-12-27:
  // the same 5 events two and three times). A page that comes back from the browser's memory still has its own copy.
  // A batch with a crash or an error is kept anyway: twice is better than lost if the signal drops now.
  const leave = () => { if (onWay && !queue.slice(0, onWay).some((e) => e.k === "crash" || e.k === "error")) lsSet(QKEY, JSON.stringify(queue.slice(onWay))); };
  setInterval(flush, 30e3);

  // What a tap was on: the element's id, a data-* choice (sport, hub, layer...), or a short button label.
  // Lists of trails, rides, saved places and search results are only counted as "list", never their names.
  const LISTS = "#list, #results, #trailHits, #wantList, #history, #keyList, [data-list], ul, ol, table";
  const DATA = ["sport", "hub", "tab", "layer", "mode", "act", "action", "view", "sheet"];
  // Places whose buttons show what people typed or who they are (the Account button, whose tooltip is the email; a
  // cabin or bike trip's names, costs, meals and notes; the friends list): only the place is sent, never the words.
  const PRIVATE = ".acct-btn, #acctWho, #tpGroup, #tpIam, #tpCost, #tpMeals, #tpJour, #tpPack, #tpPlan, #tpCatch, #tpPhotos, #tpBook, #tpCabin, #tpBikes, #tpDays, #tpStops, #skTrip, #mtTrips, #mtTripCard, .frd-who, [data-private]";
  // A button's own words, without the choices of a menu inside it (a "You are" label held every group member's name).
  const ownText = (el) => {
    let t = "";
    for (const n of el.childNodes || []) {
      if (n.nodeType === 3) t += n.nodeValue;
      else if (n.nodeType === 1 && !/^(SELECT|OPTION|TEXTAREA|INPUT)$/.test(n.tagName)) t += ` ${ownText(n)} `;
    }
    return t;
  };
  function tapName(el) {
    if (el.classList && el.classList.contains("acct-btn")) { const h = el.closest("[id]"); return `Account${h ? ` (in #${h.id})` : ""}`; }
    // A pin on the flat or 3D map: never its name (a hut, a tour, a saved spot), only that a pin was tapped.
    if (el.classList && (el.classList.contains("maplibregl-marker") || el.classList.contains("leaflet-marker-icon"))) { const h = el.parentElement && el.parentElement.closest("[id]"); return `Map marker${h ? ` (in #${h.id})` : ""}`; }
    if (el.id) return `#${el.id}`;
    for (const d of DATA) if (el.dataset && el.dataset[d] != null) return `${d}=${String(el.dataset[d]).slice(0, 40)}`;
    if (el.closest(LISTS)) {
      const box = el.closest(LISTS);
      return `list:${box.id ? "#" + box.id : box.tagName.toLowerCase()}`;
    }
    const holder = el.closest("[id]");
    const where = holder ? ` (in #${holder.id})` : "";
    if (el.closest(PRIVATE)) return `item${where}`;
    const text = scrub(el.getAttribute("aria-label") || el.title || (el.querySelector && el.querySelector("select, textarea, input") ? ownText(el) : el.innerText || el.textContent) || "").replace(/\s+/g, " ").replace(/\d+/g, "#").trim();
    if (!text) return null;
    return `${text.slice(0, 40)}${where}`;
  }
  const onTap = (e) => {
    const el = e.target.closest && e.target.closest("button, a, [role=button], [role=tab], summary, input[type=checkbox], input[type=radio], label");
    if (!el) return;
    const name = tapName(el);
    if (name) add("tap", name);
  };
  document.addEventListener("click", onTap, true);

  const sport = document.getElementById("sport");
  if (sport) sport.addEventListener("change", () => add("sport", sport.value));

  // A route that still doubles back somewhere (noback.js): in the error list, to be fixed.
  addEventListener("tf:route-back", (e) => add("error", (e.detail && e.detail.msg) || "Route doubles back"));
  const onError = (e) => add("error", `${e.message || "error"} @${(e.filename || "").split("/").pop()}:${e.lineno || 0}`);
  addEventListener("error", onError);
  // A cancelled download (AbortError, "Fetch is aborted") is the app stopping work it no longer needs, not a fault.
  const onReject = (e) => {
    if (e.reason && e.reason.name === "AbortError") return;
    // Where it came from (the first file and line in the stack): "promise: HTTP 404" alone couldn't be traced (2026-11-10).
    const m = String((e.reason && e.reason.stack) || "").match(/[a-z]+:\/\/[^\s()]*?\/([\w.-]*)(?:[?#][^\s()]*?)?:(\d+):\d+/);
    const at = m ? `${m[1] || "index"}:${m[2]}` : "";
    add("error", `promise: ${(e.reason && (e.reason.message || e.reason)) || "rejected"}${at ? ` @${at}` : ""}`);
  };
  addEventListener("unhandledrejection", onReject);
  // A page over the map (page-over.js): its taps and errors, under its own page name.
  window.tfUseWatch = (w) => {
    const name = pageOf(w.location.pathname), as = (f) => (e) => { const was = page; page = name; try { f(e); } finally { page = was; } };
    w.document.addEventListener("click", as(onTap), true);
    w.addEventListener("error", as(onError));
    w.addEventListener("unhandledrejection", as(onReject));
  };

  // Crash restarts: "tf:useAlive" is renewed every few seconds while the app is on screen and cleared when it is hidden
  // or left normally (also going to ride.html). If the page opens on screen less than a minute after it, the app died
  // and iOS reloaded it. map3d.js reports the same thing as "3d" when it happened in the 3D map.
  // "tf:useCtx" keeps where the app was (sport, flat or 3D map, the open tab), sent with the crash so the usage page
  // can say more than "Somewhere else" (alex 2026-11-02).
  const ALIVE = "tf:useAlive", CTX = "tf:useCtx";
  let afterOut = 0;
  try { if (sessionStorage.getItem("tf:signedOut")) afterOut = Date.now(); } catch {}
  // With an app build that has TrailMap.health() (AppHealth.swift / .java), the line also says whether only the page's own
  // process ended (iOS or Android reloaded the page, the app kept running) or the whole app was closed, and whether the
  // phone warned of low memory in the minute before, with the memory then (alex 2026-11-29: restarts in Skiing's 3D map
  // with nothing to say why). An older build answers nothing: the line as before.
  // An app build that also keeps "on screen" itself (h.lastCrash, alex 2026-12-03: the app stopped as Skiing's 3D map
  // opened and was reopened 2 minutes later, past the one-minute rule, so no alert came) tells a crash whenever it
  // reopens: the line then says how long after. Given once by the app, so a later page reload doesn't repeat it.
  {
    const t = Number(lsGet(ALIVE) || 0);
    // Coming from another page of the app, or back to one, is not a restart, even when the page left had no time to say
    // so (alex's test 2026-12-27: ‹ Map and My tours tapped before their page had finished loading, two false crashes).
    // A page the phone restarts is a "reload", and an app opened again comes from no page.
    const nav = performance.getEntriesByType("navigation")[0] || {}, from = document.referrer || "";
    const moved = nav.type === "back_forward" || (nav.type === "navigate" && !!from && from.startsWith(location.origin + "/"));
    const quick = !moved && t && Date.now() - t < 60e3 && document.visibilityState === "visible";
    const c = lsGet(CTX), line = c ? `app · ${c}` : "app";
    let tm = null;
    // The app's own bridge gives Capacitor.Plugins only (no registerPlugin: that comes with Capacitor's npm package, which
    // the site doesn't load), so health() was never asked and every crash line lacked "page only" / "whole app" and
    // the memory warning (alex's crash alert 2026-12-06, 6:15 PM: nothing said what restarted). Either way, as native-map.js.
    try { const C = window.Capacitor; tm = C && C.isNativePlatform && C.isNativePlatform() ? ((C.Plugins || {}).TrailMap || (C.registerPlugin ? C.registerPlugin("TrailMap") : null)) : null; } catch {}
    // No app to ask (the website, a test): the line at once, as before.
    if (!tm || typeof tm.health !== "function") { if (quick) add("crash", line); }
    else {
      // The app gives lastCrash once: a slow answer (a busy start) is still waited for, the quick line only 1.5 s.
      // diags: the phone's crash records, asked for only when they can be sent (sharing on): the app keeps them till then.
      const asked = Promise.resolve().then(() => tm.health({ diags: !off })).catch(() => null);
      // What crashed, from the phone's own records (alex 2026-12-13, after 3 Skiing 3D crashes with no report from Apple):
      // app builds since then give diags (iPhone: Apple's crash diagnostic, exception and first frames; Android: the exit
      // reason). One error line each, in parts of up to 100 characters (a line holds 120), so the alert and the usage
      // page show it. iOS can hand them over a few seconds after opening: asked again 20 s later.
      const diags = (h) => (h && Array.isArray(h.diags) ? h.diags : []).forEach((d) => {
        // Cleaned whole before it is cut, so nothing personal can hide across a cut.
        const t = scrub(String((d && d.text) || "crash").replace(/\s+/g, " "), true, 500).slice(0, 500), n = Math.ceil(t.length / 100);
        // With the site version that crashed (PREV_VER), not the one running now.
        for (let i = 0; i < n; i++) add("error", `Crash details${n > 1 ? ` ${i + 1}/${n}` : ""}: ${t.slice(i * 100, i * 100 + 100)}`, PREV_VER);
      });
      asked.then(diags);
      setTimeout(() => { if (!off) Promise.resolve().then(() => tm.health({ diags: true })).then(diags, () => {}); }, 20000);
      (quick ? Promise.race([asked, new Promise((ok) => setTimeout(() => ok(null), 1500))]) : asked).then((h) => {
      if (quick && (!h || !(h.started > 0))) { add("crash", line); return; }
      if (!h) return;
      if (quick) {
        // A new app whose last one went to the background before it ended (lastCrash 0, builds since 2026-12-03): the
        // person swiped it away, or iOS closed it in the background. Not a crash (alex 2026-12-07: the 2:20 PM "whole app"
        // in Adventure moto and the 9:05 PM one in Hiking left no crash or memory report on the phone).
        if (h.started >= t && "lastCrash" in h && !(h.lastCrash > 0)) return;
        const parts = [h.started < t ? "page only" : "whole app"];
        if (h.lastWarning > 0 && h.lastWarning > t - 60e3) parts.push(`low memory ${Math.max(0, Math.round((t - h.lastWarning) / 1000))} s before${h.freeAtWarning > 0 ? `, ${h.freeAtWarning} MB free` : ""}`);
        else if (h.warnings > 0) parts.push(`${h.warnings} low memory`);
        add("crash", `${line} · ${parts.join(" · ")}`);
        return;
      }
      if (!(h.lastCrash > 0)) return;
      // The page's last "alive" (every 5 s on screen) is the closer time; the app's own is when it came to the screen.
      const end = t > h.lastCrash ? t : h.lastCrash, mins = Math.max(1, Math.round((Date.now() - end) / 60e3));
      const parts = ["whole app", mins < 120 ? `reopened ${mins} min later` : `reopened ${Math.round(mins / 60)} h later`];
      if (h.lastCrashWarning > 0) parts.push(`low memory ${Math.max(0, Math.round((end - h.lastCrashWarning) / 1000))} s before${h.lastCrashFree > 0 ? `, ${h.lastCrashFree} MB free` : ""}`);
      add("crash", `${t > h.lastCrash ? line : "app"} · ${parts.join(" · ")}`);
      });
    }
  }
  // How much memory the phone still gives the app, while it's on screen, in alex's own usage log only (tf-admin): a line at
  // the first look and whenever it has moved by 200 MB, at most one every 15 s. alex 2026-12-22 ("make sure no phone run out of memories"): his
  // iPhone had 0.4-0.8 GB left in Skiing 3D where the test iPhone has 2.5 GB, and nothing said when the rest went.
  let roomSaid = 0, roomAt = 0, roomAsking = false;
  const room = () => {
    let tm = null;
    try { const C = window.Capacitor; tm = localStorage.getItem("tf-admin") === "1" && C && C.isNativePlatform && C.isNativePlatform() ? (C.Plugins || {}).TrailMap : null; } catch {}
    if (!tm || typeof tm.health !== "function" || off || roomAsking || document.visibilityState !== "visible") return;
    roomAsking = true;
    Promise.resolve().then(() => tm.health({})).then((h) => {
      roomAsking = false;
      const mb = h && h.freeNow;
      if (!(mb > 0) || (roomSaid && (Math.abs(mb - roomSaid) < 200 || Date.now() - roomAt < 15e3))) return;
      roomSaid = mb; roomAt = Date.now();
      add("view", `Memory left ${Math.round(mb)} MB · ${where()}`);
    }, () => { roomAsking = false; });
  };
  // The flat map within 15 s of leaving 3D says so, and the place is saved at once when 3D goes on or off: it was
  // saved every 5 s only, so a crash just after leaving 3D read "Not in 3D · 3D map" (alex 2026-11-16).
  const where = () => {
    const b = document.body.classList, sp = ["mtb", "ski", "hunt", "fish", "moto", "hike"].find((x) => b.contains("sport-" + x));
    const tab = document.querySelector("#tabbar [aria-current=true]");
    // Native 3D (the phone's own, native-map.js) has no .is3d on the page: said apart, as is a page just after Sign out.
    const m = window.tfNative && window.tfNative.isOpen && window.tfNative.isOpen() ? "native 3D" : document.querySelector(".is3d") ? "3D map" : Date.now() - (window.tf3dLeftAt || 0) < 15e3 ? "flat map just after 3D" : "flat map";
    return [sp, m, tab ? `${(tab.textContent || "").trim().slice(0, 12)} tab` : "", afterOut && Date.now() - afterOut < 30e3 ? "after Sign out" : ""].filter(Boolean).join(" · ");
  };
  const alive = (v) => { try { if (v && !window.tfReloading) { localStorage.setItem(ALIVE, String(Date.now())); localStorage.setItem(CTX, where()); } else localStorage.removeItem(ALIVE); } catch {} };
  addEventListener("tf:3d", () => { if (document.visibilityState === "visible") alive(true); });
  setInterval(() => { if (document.visibilityState === "visible") alive(true); }, 5000);
  setInterval(room, 5000);
  // A new sport or tab is kept at once, not at the next 5 s: alex's crash 2026-12-06 came 2 s after picking Skiing and
  // tapping its Ski tab, and the alert read "MTB · Trails tab". Watched where it shows (the page's sport class, the tab
  // bar's current tab), whatever changed it (a pick, a resort opened from search, a link), once the page is done (next turn).
  // At most every 300 ms (a class that flips while the map moves costs nothing more), the last change always kept.
  let soon = 0, keptAt = 0;
  const aliveSoon = () => {
    if (soon) return;
    soon = setTimeout(() => { soon = 0; keptAt = Date.now(); if (document.visibilityState === "visible") alive(true); }, Math.max(0, 300 - (Date.now() - keptAt)));
  };
  try {
    const mo = new MutationObserver(aliveSoon);
    mo.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    const bar = document.getElementById("tabbar");
    if (bar) mo.observe(bar, { attributes: true, subtree: true, attributeFilter: ["aria-current"] });
  } catch {}
  alive(true);
  // How long the page took to be ready, from the start of loading.
  // Also where that time went (alex's Speed card, 2026-10-29: 4.5 s): the page itself arriving, then its scripts running.
  const timePage = () => {
    if (window.tfAwayBeat) window.tfAwayBeat();   // asleep since, while the last scripts loaded
    add("speed", "page", Math.round(performance.now()));
    const n = performance.getEntriesByType && performance.getEntriesByType("navigation")[0];
    if (n && n.responseEnd > 0) add("speed", "html", Math.round(n.responseEnd));
    // Where the page's own wait went: the saved-copy helper (sw.js) starting, then the page's first bytes (the iPhone
    // app's page took 3-4 s on alex's phone, 2026-11-21, with scripts only ~0.4 s after it).
    if (n && n.workerStart > 0) add("speed", "sw", Math.round(n.workerStart));
    if (n && n.responseStart > 0) add("speed", "first", Math.round(n.responseStart));
    if (n && n.domContentLoadedEventEnd > 0) add("speed", "dcl", Math.round(n.domContentLoadedEventEnd));
  };
  if (document.readyState === "complete") timePage(); else addEventListener("load", timePage);

  // How long a sport switch takes on real devices (alex 2026-12-15: "Measure it on real phones"; the nightly stay-open
  // test's computer draws 3D with no graphics chip, so its 3D switch times say little about phones). "switch": from
  // the pick to the first frame drawn after every script answered the switch. "switch3d", only with the website's
  // 3D map open: until that map stopped moving with its heights and photos in (30 s or more counts as 30 s).
  // The phones' own map (native 3D) has no "drawn after a switch" signal yet: only "switch" is timed there.
  let swAt = 0, swRun = 0;
  if (sport) sport.addEventListener("change", () => { swAt = performance.now(); }, true);
  window.addEventListener("tf:sport", (e) => {
    const t0 = swAt, run = ++swRun;
    swAt = 0;
    if (!t0 || document.visibilityState !== "visible") return;
    const seen = () => run === swRun && document.visibilityState === "visible";
    // A sport's own scripts can still be on their way the first time it is picked (winter.js tfLoadSport): the wait
    // people have ends when those ran, not when the switch was sent.
    const scripts = window.tfLoadSport ? Promise.race([window.tfLoadSport(e && e.detail).catch(() => {}), new Promise((r) => setTimeout(r, 30000))]) : Promise.resolve();
    scripts.then(() => requestAnimationFrame(() => setTimeout(() => requestAnimationFrame(() => {
      if (!seen()) return;
      add("speed", "switch", Math.round(performance.now() - t0));
      const g = window.trailMap3d;
      if (!g || !document.querySelector("#map.is3d")) return;
      // The photos the 3D map shows now (map3d.js photoSource).
      const ready = () => {
        if (g.isMoving() || (g.loaded && !g.loaded())) return false;
        const photo = g.getLayer("adv-bg") ? "names" : ["winter", "live", "topo", "osm", "sat"].find((id) => g.getLayer(id) && g.getLayoutProperty(id, "visibility") !== "none") || "sat";
        return ["dem", photo].every((id) => !g.getSource(id) || g.isSourceLoaded(id));
      };
      // Still for 3 looks in a row (the 3D map redraws its ground a moment after the switch): timed at the first.
      let stillAt = 0, looks = 0;
      const poll = setInterval(() => {
        try {
          const ms = performance.now() - t0;
          if (!seen() || window.trailMap3d !== g || !document.querySelector("#map.is3d")) return clearInterval(poll);
          if (ms < 30000) {
            if (!ready()) { looks = 0; return; }
            if (!looks++) stillAt = ms;
            if (looks < 3) return;
          } else stillAt = 30000;
          clearInterval(poll);
          add("speed", "switch3d", Math.round(Math.min(stillAt, 30000)));
        } catch { clearInterval(poll); }
      }, 100);
    }), 0))).catch(() => {});
  });

  // A visit's length counts only time on screen.
  let shownAt = Date.now();
  const opened = () => { shownAt = Date.now(); add("open", sport ? sport.value : null); flush(); };
  // A page that goes away says pagehide first, then hidden: its end is counted once.
  let left = false;
  addEventListener("pageshow", () => { left = false; });
  document.addEventListener("visibilitychange", () => {
    if (left && document.visibilityState === "hidden") return;
    if (document.visibilityState === "hidden") { typing.forEach((_, b) => sendSearch(b)); alive(false); add("end", null, Date.now() - shownAt); flush(); }
    else {
      if (Date.now() - Number(lsGet("tf:useSeen") || 0) > SESSION_GAP) { session = rid().slice(0, 12); lsSet("tf:useSession", session); }
      alive(true); opened();
    }
  });
  addEventListener("pagehide", () => { typing.forEach((_, b) => sendSearch(b)); alive(false); if (document.visibilityState !== "hidden") { add("end", null, Date.now() - shownAt); flush(); } leave(); left = true; });
  if (document.readyState === "complete") opened(); else addEventListener("load", opened);
})();
