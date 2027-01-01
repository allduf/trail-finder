// Crash and slowness reports to Sentry (alex 2026-12-10: see crashes and lag on real phones and computers, like the
// 3D map turning slowly on a computer, without recording videos). It adds to usage.js, never replaces it: usage.js
// keeps the crash lines, the admin alerts (app-alert.yml, admin-push.mjs) and the usage page. Sentry adds where in the
// code an error happened (the stack) and the slow moments, with the sport and map on screen.
// Loaded by usage.js only on a phone or browser that said Share (How the app is used, Law 25: off until a yes), a few
// seconds after the page is ready, so it never slows opening; Don't share stops it at once. Never in tests.
// Nothing personal: no user, no internet address (sendDefaultPii off), no Session Replay (not in this bundle), and
// every text and web address is cleaned of map points, emails and phone numbers before it leaves (scrub below).
// Reports are kept in Sentry's EU region (ingest.de.sentry.io). Sentry's own alerts stay off: alerts go to alex's
// phone through admin-push.mjs only (never email).
(() => {
  if (window.tfSentry) return;
  // Only while this device says Share (usage.js tf:useOn): a Don't share tapped while this file was still loading wins.
  const shared = () => { try { return localStorage.getItem("tf:useOn") === "1"; } catch { return false; } };
  if (!shared()) return;
  // Not on Google Play's review phones (screen 435x725, an old Android web viewer the map can't run on) or an Android
  // emulator, as the usage page leaves them out (usage.html reviewDevices): every Sentry report of the week of
  // 2026-12-07 came from them (OnePlus8Pro, Android 11) and buried the testers' own.
  const size = `${Math.min(screen.width, screen.height)}x${Math.max(screen.width, screen.height)}`;
  if (size === "435x725" || /sdk_gphone|emulator/i.test(navigator.userAgent || "")) return;
  const DSN = "https://d705013a3fc9a1f68d32711cebee72f3@o4512578258337792.ingest.de.sentry.io/4512578279768144";
  const LIB = "vendor/sentry-browser-11.25.0.min.js";
  const C = window.Capacitor;
  const native = !!(C && C.isNativePlatform && C.isNativePlatform());
  const plat = native ? (C.getPlatform && C.getPlatform()) || "ios" : "web";
  let stopped = false;   // Don't share: nothing more leaves
  const page = (location.pathname.split("/").pop() || "index.html").replace(/\.html$/, "") || "index";

  // The same cleaning as usage.js: emails, map points (two numbers with 3+ decimals, or one with 4+) and phone numbers.
  // Web addresses lose their ?query and #part, where map points and search words live (Open-Meteo, the map's #place).
  const scrub = (t) => String(t)
    .replace(/[\w.%+#-]+@[\w#-]+(?:\.[\w#-]+)+/g, "[email]")
    .replace(/-?\d{1,3}\.\d{3,}\s*[,; /]\s*-?\d{1,3}\.\d{3,}/g, "[point]")
    .replace(/-?\b\d{1,3}\.\d{4,}\b/g, "[point]")
    .replace(/\+?\d(?:[\s().-]*\d){8,14}/g, "[phone]");
  const cleanUrl = (u) => scrub(String(u).replace(/[?#].*$/, ""));
  // Web addresses inside a longer text (a timed request is "GET https://...?latitude=50.116&..."), and the page's own
  // addresses ("/#13/50.12/-122.95" in a navigation breadcrumb) lose their ?query and #part too.
  const cleanText = (t) => scrub(String(t).replace(/(\bhttps?:\/\/[^\s?#"'<>]*)[?#][^\s"'<>]*/g, "$1"));
  const DROP = new Set(["http.query", "url.query", "http.fragment", "url.fragment", "query_string"]);
  // Ids and times stay as they are (a trace id can hold a run of digits that reads like a phone number).
  const KEEP = new Set(["event_id", "trace_id", "span_id", "parent_span_id", "segment_id", "id", "sdk", "release", "environment", "timestamp", "start_timestamp", "debug_meta", "platform"]);
  const deep = (v, d = 0) => {
    if (typeof v === "string") return /^(https?:\/\/|\/|[?#])/.test(v) ? cleanUrl(v) : cleanText(v);
    if (!v || typeof v !== "object" || d > 8) return v;
    if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) v[i] = deep(v[i], d + 1); return v; }
    for (const k of Object.keys(v)) if (DROP.has(k)) delete v[k]; else if (!KEEP.has(k)) v[k] = deep(v[k], d + 1);
    return v;
  };
  const clean = (ev) => {
    if (!ev || stopped || !shared()) return null;
    delete ev.user; delete ev.server_name;
    if (ev.request) { delete ev.request.cookies; delete ev.request.query_string; delete ev.request.data; if (ev.request.headers) ev.request.headers = { "User-Agent": ev.request.headers["User-Agent"] }; }
    return deep(ev);
  };

  // Where the app is: the sport, the map (native 3D, web 3D or flat) and the open tab, as usage.js says it.
  const where = () => {
    const b = document.body && document.body.classList;
    const sport = b ? ["mtb", "ski", "hunt", "fish", "moto", "hike"].find((x) => b.contains("sport-" + x)) || "none" : "none";
    const map = window.tfNative && window.tfNative.isOpen && window.tfNative.isOpen() ? "native 3D" : document.querySelector(".is3d") ? "3D" : "flat";
    const tab = document.querySelector("#tabbar [aria-current=true]");
    return { sport, map, tab: tab ? (tab.textContent || "").trim().slice(0, 12) : "" };
  };

  let S = null, build = "", timer = 0;
  // What was going on at a freeze, for the next one with no tap before it (Sentry TRAIL-FINDER-APP-14, 2026-12-19: Skiing
  // stuck 5.3 s on the Saved tab after a burst of 3D height downloads): an offline map save's state (offline.js
  // "tf:offline") and the time since the last tap.
  let offline = "", tapAt = 0;
  addEventListener("tf:offline", (e) => { const d = (e && e.detail) || {}; offline = d.state ? `${d.state}${d.pct != null ? " " + d.pct + "%" : ""}` : ""; });
  addEventListener("pointerdown", () => { tapAt = performance.now(); }, true);
  const sent = new Map();   // kind -> times sent this visit (a slow phone reports a few, not hundreds)
  const report = (kind, msg, extra, max = 3) => {
    if (!S || stopped) return;
    const n = sent.get(kind) || 0;
    if (n >= max) return;
    sent.set(kind, n + 1);
    const w = where();
    S.withScope((sc) => {
      sc.setLevel("warning");
      sc.setTag("lag", kind); sc.setTag("sport", w.sport); sc.setTag("map", w.map);
      sc.setFingerprint(["lag", kind, w.sport, w.map]);
      sc.setContext("lag", { ...extra, tab: w.tab, ...(offline ? { offline } : {}), ...(tapAt ? { sinceTap: Math.round(performance.now() - tapAt) } : {}) });
      S.captureMessage(msg);
    });
  };

  // A freeze: a timer due every 500 ms that fires a second or more late while the app is on screen means the page was
  // stuck that long. Works on every phone (iPhone's WebKit has no long-task timings). Costs one timer, nothing drawn.
  // Told one tick later: a phone coming back to the app can run this timer before the page hears it is on screen again, so
  // its sleep looked like a freeze (alex's iPhone 2026-12-31, recording a ski tour in a pocket: "Page stuck 14.1 s", 34 ms
  // before the page heard it was back). Back on screen within that tick: it was asleep, not stuck.
  let tick = performance.now(), held = 0;
  const stuck = () => { const late = held; held = 0; if (late) report("freeze", `Page stuck ${(late / 1000).toFixed(1)} s`, { ms: Math.round(late) }); };
  const freeze = () => {
    const now = performance.now(), late = now - tick - 500;
    tick = now;
    stuck();
    // Over 30 s late is the phone or computer waking up (timers wait while asleep), not a stuck page.
    if (late >= 1000 && late < 30000 && document.visibilityState === "visible") held = late;
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") held = 0; else stuck();   // put away right after a real one: still told
    tick = performance.now();
  });
  // A confirm, alert or prompt box holds the page's timers while it is open, for as long as the person takes to read it:
  // that wait is not a stuck page (Sentry TRAIL-FINDER-APP-A, 2026-12-19: "Page stuck 1.3 s" and "6.4 s", each right
  // after a Delete tap in Offline maps, whose confirm box asks first). The clock starts again when the box closes.
  for (const k of ["confirm", "alert", "prompt"]) {
    const f = window[k];
    if (typeof f !== "function" || f.tfTimed) continue;
    const g = function (...a) { try { return f.apply(this, a); } finally { tick = performance.now(); } };
    g.tfTimed = true;
    window[k] = g;
  }

  // Slow map moves: while a finger or the mouse drags the map (turning the 3D map on a computer, alex 2026-12-10), the
  // frames drawn are counted; a drag of a second or more at under 20 frames a second is reported with its speed.
  // Frames are counted only during a drag, so nothing runs when the map is still.
  let drag = null;
  const onFrame = () => { if (!drag) return; drag.frames++; drag.raf = requestAnimationFrame(onFrame); };
  const MAP = "#map, .maplibregl-canvas, .leaflet-container, canvas";
  const down = (e) => {
    // A second finger on the map turns or tilts it: the same drag, counted as a turn.
    if (drag && e.pointerType === "touch") { drag.turn = true; return; }
    if (drag || stopped || !(e.target && e.target.closest && e.target.closest(MAP))) return;
    drag = { id: e.pointerId, t0: performance.now(), frames: 0, turn: e.button === 2 || e.ctrlKey, raf: requestAnimationFrame(onFrame) };
  };
  const up = (e) => {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const d = drag; drag = null; cancelAnimationFrame(d.raf);
    const ms = performance.now() - d.t0, fps = (d.frames * 1000) / ms;
    if (ms >= 1000 && d.frames > 2 && fps < 20) report("map move", `Slow map ${d.turn ? "turn" : "move"}: ${Math.round(fps)} frames a second`, { fps: Math.round(fps), ms: Math.round(ms), turn: !!d.turn });
  };

  // Load times over the 2-second rule that usage.js measures (page, map, 3D, native 3D, lists, sign-in check).
  // A slow 3D open ("3D mountains shown") also says which step took the time (map3d.js tf3dSteps: library wait, tilt start, frames and
  // the longest wait between two, photo layer; numbers and a layer name only).
  const steps3d = (what) => {
    const d = what === "3dshape" && window.tf3dSteps;   // (set just before that report, for the same open)
    if (!d) return {};
    const o = {};
    for (const k of ["lib", "tilt", "frames", "worstGap"]) if (Number.isFinite(d[k])) o["3d_" + k] = d[k];
    if (typeof d.photos === "string") o["3d_photos"] = d.photos.slice(0, 12);
    return o;
  };
  const slow = (what, ms) => { if (ms > 2000) report("slow " + String(what).split(":")[0], `Slow ${what}: ${(ms / 1000).toFixed(1)} s`, { what: String(what).slice(0, 40), ms: Math.round(ms), ...steps3d(what) }); };

  const start = () => {
    const Sn = window.Sentry;
    if (!Sn || stopped) return;
    Sn.init({
      dsn: DSN,
      release: `trail-finder@${window.tfAppV && /^\d+$/.test(String(window.tfAppV)) ? window.tfAppV : "dev"}`,
      environment: plat === "web" ? "website" : plat === "android" ? "android-app" : "iphone-app",
      sendDefaultPii: false,
      // A few page loads are timed (performance, slow frames): keeps within the free plan.
      tracesSampleRate: 0.05,
      // No sentry-trace headers on the app's own requests (Supabase, weather, tiles): they could be refused, and say nothing.
      tracePropagationTargets: [],
      // Sentry's session counts are left out: they ask Sentry to keep the internet address ("{{auto}}").
      integrations: (all) => all.filter((i) => !/^(BrowserSession|Breadcrumbs)$/.test(i.name))
        .concat(Sn.browserTracingIntegration({ enableInp: true, enableLongAnimationFrame: true }), Sn.breadcrumbsIntegration({ console: false })),
      maxBreadcrumbs: 30,
      // Errors from browser add-ons and old viewers that the app can't fix (as usage.js leaves them out).
      ignoreErrors: ["Script error.", "ResizeObserver loop", "AbortError"],
      denyUrls: [/^(chrome|moz|safari(-web)?)-extension:\/\//],
      beforeSend: clean,
      beforeSendTransaction: clean,
      beforeBreadcrumb: (b) => (b && b.category === "ui.input" ? null : deep(b)),
      initialScope: { tags: { platform: plat, page } },
    });
    S = Sn;
    if (build) S.setTag("app_build", build);
    if (/^\d+$/.test(String(window.tfAppV))) S.setTag("site_version", String(window.tfAppV));
    // Each error says the sport and map at that moment.
    S.addEventProcessor((ev) => { const w = where(); ev.tags = { ...(ev.tags || {}), sport: ev.tags && ev.tags.sport || w.sport, map: ev.tags && ev.tags.map || w.map }; return ev; });
    tick = performance.now();
    timer = setInterval(freeze, 500);
    addEventListener("pointerdown", down, true); addEventListener("pointerup", up, true); addEventListener("pointercancel", up, true);
    (window.tfSlowQ || []).forEach((a) => slow(...a));
    window.tfSlowQ = [];
  };

  // The app build (iPhone or Android build number), when the app gives it.
  try {
    const App = native && ((C.Plugins || {}).App || (C.registerPlugin ? C.registerPlugin("App") : null));
    if (App && App.getInfo) App.getInfo().then((i) => { build = String((i && i.build) || ""); if (S && build) S.setTag("app_build", build); }).catch(() => {});
  } catch {}

  window.tfSentry = {
    slow: (what, ms) => (S ? slow(what, ms) : (window.tfSlowQ = window.tfSlowQ || []).push([what, ms])),
    // Don't share: nothing more is sent from this visit.
    stop() { stopped = true; drag = null; clearInterval(timer); try { S && S.close(0); } catch {} },
    _test: { scrub, clean, deep },
  };
  if (window.Sentry && window.Sentry.init) { start(); return; }
  const el = document.createElement("script");
  el.src = LIB; el.async = true; el.onload = start;
  document.head.append(el);
})();
