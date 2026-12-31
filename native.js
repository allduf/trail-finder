// Inside the phone apps (iPhone: ios-app/, Android: android-app/, both Capacitor) only: makes the website behave like a
// native app. On the website this file does nothing. The app opens the live site, and Capacitor adds window.Capacitor with the native plugins
// listed in ios-app/package.json, so the site keeps one code path and these swaps happen here:
// - no page zoom, no text selection or long-press callouts outside text boxes, no grey tap flash
// - navigator.share -> the iPhone share sheet (Share plugin)
// - navigator.wakeLock -> KeepAwake plugin (WKWebView has no screen wake lock), used by ride.html and navigate.js
// - small vibrations on record start/stop and on Save buttons (Haptics plugin); window.tfHaptic(style) for others
// - the launch screen stays until the map has drawn, at most 1.2 s after the page is ready (SplashScreen plugin)
// - a light tick when a switch, tab, sport or segment button is tapped (alex 2026-11-29: feel like an app)
// - the keyboard's Enter key says Search or Done, and Done (or a tap outside the box) closes the keyboard
// - shared trailfinderapp.ca links (#pin=, #trail=, #route=, #trip=, #live=) tapped outside the app open in it (App plugin)
// Android only:
// - the phone's Back button (or back swipe) closes what's open (a popup, card, menu), then goes back a page, and on the
//   map itself puts the app away like the Home button (a ride keeps recording), instead of closing it
// - the status bar icons stay readable on the light and the dark theme (SystemBars)
// iPhone only:
// - a swipe from the left edge of the screen goes back, like the ← Back button and the iPhone's own apps (Android
//   has its own back gesture, above)
(function () {
  // iPhones show a button's pressed look (theme.css :active) only on a page that listens for touches. Passive and
  // empty: it costs nothing. On the website too.
  document.addEventListener("touchstart", () => {}, { passive: true });
  const C = window.Capacitor;
  if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;
  const plugin = (name) => (C.registerPlugin ? C.registerPlugin(name) : (C.Plugins || {})[name]);
  const Share = plugin("Share"), Haptics = plugin("Haptics"), KeepAwake = plugin("KeepAwake"), Splash = plugin("SplashScreen");

  document.documentElement.classList.add("in-app");
  const css = document.createElement("style");
  css.textContent = `
    html.in-app, html.in-app body { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
    html.in-app input, html.in-app textarea, html.in-app select, html.in-app [contenteditable] { -webkit-user-select: text; user-select: text; -webkit-touch-callout: default; }`;
  document.head.appendChild(css);
  const vp = document.querySelector('meta[name="viewport"]');
  if (vp && !/maximum-scale/.test(vp.content)) vp.content += ", maximum-scale=1, user-scalable=no";

  // Share sheet. Pictures (ski points) still go through the web share, which can carry files.
  const webShare = navigator.share && navigator.share.bind(navigator);
  navigator.share = async (data = {}) => {
    if (data.files && data.files.length && webShare) return webShare(data);
    try { await Share.share({ title: data.title, text: data.text, url: data.url, dialogTitle: data.title }); }
    catch (e) { if (!/cancel/i.test(String(e && e.message))) throw e; throw new DOMException("Share canceled", "AbortError"); }
  };

  // Screen wake lock with the same shape as the web one: request("screen") gives a sentinel with release().
  const held = new Set();
  const wakeLock = {
    async request() {
      await KeepAwake.keepAwake();
      const listeners = [];
      const s = {
        released: false, type: "screen",
        addEventListener(t, f) { if (t === "release") listeners.push(f); },
        removeEventListener() {},
        async release() {
          if (s.released) return;
          s.released = true; held.delete(s);
          if (!held.size) await KeepAwake.allowSleep().catch(() => {});
          listeners.forEach((f) => { try { f(); } catch {} });
        },
      };
      held.add(s);
      return s;
    },
  };
  try { Object.defineProperty(navigator, "wakeLock", { value: wakeLock, configurable: true }); } catch {}

  // Files the page saves (GPX, CSV, a calendar file, a picture: an <a download> with a blob: or data: address) do nothing in
  // the phone apps' web views. Builds with the TFFiles call (ios-app SceneDelegate.swift, android-app TFFilesPlugin.java)
  // write the file and open the phone's share sheet (Save to Files, AirDrop, another app). Older builds keep the old way.
  const Files = plugin("TFFiles");
  const filesOk = () => !!((C.isPluginAvailable && C.isPluginAvailable("TFFiles")) || (C.PluginHeaders || []).some((h) => h.name === "TFFiles"));
  const isFile = (a) => !!a && a.hasAttribute && a.hasAttribute("download") && /^(blob|data):/.test(a.href || "") && filesOk();
  const saveFile = async (a) => {
    const blob = await (await fetch(a.href)).blob();
    const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = no; r.readAsDataURL(blob); });
    await Files.save({ name: a.getAttribute("download") || "trail-finder", mime: blob.type || "application/octet-stream", data });
  };
  const aClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!isFile(this)) return aClick.call(this);
    saveFile(this).catch(() => {});
  };
  document.addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest("a[download]");
    if (!isFile(a)) return;
    e.preventDefault();
    saveFile(a).catch(() => {});
  }, true);

  window.tfHaptic = (style = "LIGHT") => { try { Haptics.impact({ style }); } catch {} };
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("button");
    if (!b || b.disabled) return;
    if (b.matches("button.rec, [data-haptic]")) window.tfHaptic("MEDIUM");
    else if (/^\s*(save|☆|★|✓ ridden|\+ ridden|enregistrer|✓ roulé|\+ roulé)/i.test(b.textContent || "")) window.tfHaptic("LIGHT");
    // A choice between a few (the tab bar, the sport, a segment or a mode): the iPhone's own light tick.
    else if (b.matches("#tabbar [data-nav], [data-sport], .hub-seg button, .modes button, .periods button, [role=tab]")
      && !["aria-pressed", "aria-selected", "aria-current"].some((k) => { const v = b.getAttribute(k); return v && v !== "false"; })) window.tfHaptic("LIGHT");
  }, true);
  // A switch or tick box turned by a finger (a change from code fires no event).
  document.addEventListener("change", (e) => { if (e.target.matches && e.target.matches("input[type=checkbox], input[type=radio]")) window.tfHaptic("LIGHT"); }, true);

  // The keyboard's Enter key: Search in a search box, Done in other one-line boxes, and Done closes the keyboard
  // (the iPhone app has no ^ v Done bar over it). Boxes that set their own enterkeyhint keep it.
  const ONE_LINE = "input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=button]):not([type=submit]):not([type=reset]):not([type=color]):not([type=image]):not([type=hidden])";
  const SEARCHY = /search|find|look for|recherch|cherch|trouv/i;
  document.addEventListener("focusin", (e) => {
    const f = e.target;
    if (!f.matches || !f.matches(ONE_LINE) || f.hasAttribute("enterkeyhint")) return;
    const words = [f.type, f.getAttribute("placeholder"), f.getAttribute("aria-label"), f.id, f.name].join(" ");
    f.setAttribute("enterkeyhint", f.type === "search" || SEARCHY.test(words) ? "search" : "done");
    f.dataset.tfKey = "1";
  }, true);
  document.addEventListener("keydown", (e) => {
    const f = e.target;
    if (e.key !== "Enter" || e.isComposing || !f.dataset || !f.dataset.tfKey || f.getAttribute("enterkeyhint") !== "done") return;
    setTimeout(() => { if (document.activeElement === f) f.blur(); }, 0);
  });
  // A tap outside the box being typed in closes the keyboard, as in the phone's own apps. Not a scroll or a drag
  // (the finger moved), and not a tap on the box's own buttons (a clear ×, a list of matches under it).
  let outTap = null;
  document.addEventListener("touchstart", (e) => {
    const a = document.activeElement;
    outTap = null;
    if (!a || !a.matches || !a.matches(ONE_LINE + ", textarea, [contenteditable=''], [contenteditable=true]") || e.touches.length !== 1) return;
    const t = e.target;
    if (!t || !t.closest || t === a || a.contains(t) || t.closest("input, textarea, select, label, [contenteditable]")) return;
    const box = a.closest(".ps-box, .search, .tsearch, form, [role=search], [role=combobox]") || a.parentElement;
    if (box && box.contains(t)) return;
    outTap = { a, x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, { passive: true, capture: true });
  document.addEventListener("touchmove", (e) => {
    if (outTap && Math.hypot(e.touches[0].clientX - outTap.x, e.touches[0].clientY - outTap.y) > 10) outTap = null;
  }, { passive: true, capture: true });
  document.addEventListener("touchend", () => {
    const o = outTap; outTap = null;
    // After the tap's own click, so what was tapped stays where the finger was.
    if (o) setTimeout(() => { if (document.activeElement === o.a) o.a.blur(); }, 80);
  }, { passive: true, capture: true });

  // A sport's card still showing in the sheet (a hike, a bike trip, Saved tours, a moto stop) has a close button marked
  // data-back-close (never one that throws away a planned route): Back closes it. Only one that's on screen and on top
  // where a finger would tap it, and not while a walk or route is being drawn (Hunting's Draw a walk: closing its trip
  // card ends the drawing).
  const backCloser = () => {
    if (/(^|\s)[\w]+-drawing(\s|$)/.test(document.body.className)) return null;
    const onTop = (b) => {
      if (b.disabled || b.closest("[hidden], dialog, [inert], [aria-hidden='true']")) return false;
      const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (!r.width || x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false;
      const el = document.elementFromPoint(x, y);
      return !!el && (el === b || b.contains(el));
    };
    // Else one in a card that's showing but scrolled out of view in the sheet (Side by side run 2026-12-04, Android: Back
    // pressed 3 to 5 times on the Bike trips list put the app away with the card still open).
    const shown = (b) => !b.disabled && !b.closest("[hidden], dialog, [inert], [aria-hidden='true']") && b.getBoundingClientRect().width > 0;
    const all = [...document.querySelectorAll("[data-back-close]")];
    return all.filter(onTop).pop() || all.filter(shown).pop() || null;
  };

  // Not in a page over the map (page-over.js): the map page hears the Back button, and passes it on.
  if (!window.tfFramed && C.getPlatform && C.getPlatform() === "android") {
    const App = plugin("App"), Bars = plugin("SystemBars");
    // What's open on the page, roughly: whatever Escape closes changes one of these.
    const shape = () => [document.querySelectorAll("[hidden]").length, document.querySelectorAll("dialog[open], [aria-expanded=\"true\"]").length,
      document.documentElement.className, document.body.className, location.hash].join("|");
    const steady = () => [document.querySelectorAll("dialog[open], [aria-expanded=\"true\"], #tfRisk").length,
      document.documentElement.className, document.body.className, location.hash].join("|");
    if (App && App.addListener) App.addListener("backButton", (e) => {
      const dlg = [...document.querySelectorAll("dialog[open]")].pop();
      if (dlg) {
        // Like Escape: a dialog closes unless it keeps itself open on purpose. The terms (risk.js) do: Back doesn't
        // agree for you, so it puts the app away instead, as on the map.
        const ev = new Event("cancel", { cancelable: true });
        dlg.dispatchEvent(ev);
        if (!ev.defaultPrevented && dlg.open) dlg.close();
        else if (dlg.open && dlg.matches(".tf-terms") && App.minimizeApp) App.minimizeApp().catch(() => {});
        return;
      }
      const a = document.activeElement;
      if (a && a.matches && a.matches("input, textarea, select")) { a.blur(); return; }
      const before = shape(), steady0 = steady();
      const esc = new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true, cancelable: true });
      // A handler that took the key (preventDefault, like risk.js's trip note) or closed something right away: done.
      if (!(document.body || document).dispatchEvent(esc) || shape() !== before) return;
      // The map page's own steps back (a tab's sheet, a page in it, a trail's card) are a history entry it holds
      // (index.html tfNavHeld): Back takes it at once, like the back gesture in a browser. Before, Back on the map page
      // put the app away with Find, Saved or More open; with a live map (3D, radar) a later look saw the map's own
      // changes as "something closed" and Back did nothing (deep Android test 2026-11-21).
      if (window.tfNavHeld && window.tfNavHeld()) { history.back(); return; }
      // Its entry isn't on yet (an earlier step back is still landing on a busy phone): the same step, without it.
      if (window.tfBackSwipe && window.tfBackSwipe.can()) { window.tfBackSwipe.go(); return; }
      // Later closers (a timer, a frame) are looked for once more, without the noisy [hidden] count.
      setTimeout(() => {
        if (steady() !== steady0) return;
        // A sport's card still showing in the sheet: Back closes it before the app goes away (alex 2026-11-22: "Close the
        // card first").
        const x = backCloser();
        if (x) { x.click(); return; }
        // Native 3D under the page (native-map.js): with nothing else to close, Back goes to the flat map.
        if (window.tfNative && window.tfNative.backOut && window.tfNative.backOut()) return;
        if (e && e.canGoBack && history.length > 1 && !/\/(index\.html)?$/.test(location.pathname)) history.back();
        else if (App.minimizeApp) App.minimizeApp().catch(() => {});
      }, 60);
    });
    // Status bar and gesture bar icons: dark on the light theme, light on the dark one.
    const bars = () => {
      if (!Bars || !Bars.setStyle) return;
      const m = getComputedStyle(document.body).backgroundColor.match(/\d+/g) || [242, 239, 231];
      const dark = (0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]) < 128;
      Bars.setStyle({ style: dark ? "DARK" : "LIGHT" }).catch(() => {});
    };
    const later = () => setTimeout(bars, 50);
    if (document.body) later(); else addEventListener("DOMContentLoaded", later);
    new MutationObserver(later).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", later);
  }

  if (C.getPlatform && C.getPlatform() === "ios") {
    // Swipe back from the left edge (alex 2026-11-29: "as intuitive as possible"). The page says what Back means there
    // (index.html window.tfBackSwipe: { can(), el(), go() }: a card, a page in the sheet, How it works); other pages go
    // back to the page before (a page can say no: ride.html while recording). A finger that starts within 24 px of the
    // edge, not on the map (a pan from the edge stays a pan) nor on a row that scrolls sideways, and goes right more
    // than down. What Back means is only worked out once the finger has gone right, so a touch costs nothing. What's going away slides with the finger and a round arrow shows; past
    // 70 px it goes back on release, with a light tick. Listeners are passive: scrolling is never held up.
    const EDGE = 24, GO = 70;
    const page = () => {
      const P = window.tfBackSwipe;
      if (P && P.can) return P.can() ? P : P.only ? null : backCard();
      if (history.length > 1 && !/\/(index\.html)?$/.test(location.pathname)) return { el: () => document.body, go: () => history.back() };
      return backCard();
    };
    const backCard = () => {
      const x = backCloser();
      return x ? { el: () => x.closest("section, aside, article, .card, [role=dialog]") || null, go: () => x.click() } : null;
    };
    let sw = null, arrow = null;
    const showArrow = (p) => {
      if (!arrow) {
        arrow = document.createElement("div");
        arrow.setAttribute("aria-hidden", "true");
        arrow.style.cssText = "position:fixed;left:0;top:50%;width:40px;height:40px;margin-top:-20px;border-radius:50%;z-index:100000;pointer-events:none;"
          + "display:grid;place-items:center;background:var(--panel,#fff);color:var(--fg,#10230f);box-shadow:0 2px 10px rgba(0,0,0,.25)";
        arrow.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>';
        document.body.append(arrow);
      }
      arrow.style.transform = `translateX(${Math.round(-44 + 56 * Math.min(1, p))}px) scale(${p >= 1 ? 1.1 : 1})`;
      arrow.style.opacity = String(Math.min(1, p * 1.4));
    };
    // Always puts things back as they were (a second finger, a cancelled touch): no arrow or slid sheet left behind.
    const end = (go) => {
      const o = sw; sw = null;
      if (!o || !o.on) return;
      if (arrow) { arrow.remove(); arrow = null; }
      const el = o.el;
      if (el) {
        // The element's own transitions (the sheet's height) keep going, with the slide back added.
        const back = (o.css && o.css !== "none" && !/^all 0s/.test(o.css) ? o.css + ", " : "") + "translate .18s ease-out";
        el.style.transition = back;
        el.style.translate = "";
        setTimeout(() => { if (el.style.transition === back) el.style.transition = o.tr; }, 200);
      }
      if (go) { window.tfHaptic("LIGHT"); o.p.go(); }
    };
    // Read by index.html's sheet: a finger on its way back doesn't drag the sheet up or down.
    window.tfEdgeSwipe = () => !!(sw && sw.on);
    const sideScroll = (t) => {
      for (let n = t; n && n !== document.body && n.nodeType === 1; n = n.parentElement) {
        if (n.scrollWidth > n.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return true;
      }
      return false;
    };
    document.addEventListener("touchstart", (e) => {
      end(false);
      if (e.touches.length !== 1 || e.touches[0].clientX > EDGE) return;
      const t = e.target;
      if (t && t.closest && t.closest(".leaflet-container, .maplibregl-map, canvas, input[type=range]") && !t.closest("#panel, dialog")) return;
      sw = { t, x: e.touches[0].clientX, y: e.touches[0].clientY, on: false, p: null, el: null, tr: "", css: "" };
    }, { passive: true, capture: true });
    document.addEventListener("touchmove", (e) => {
      if (!sw) return;
      if (e.touches.length !== 1) { end(false); return; }
      const dx = e.touches[0].clientX - sw.x, dy = e.touches[0].clientY - sw.y;
      if (!sw.on) {
        if (Math.abs(dy) > 12 && Math.abs(dy) > dx) { sw = null; return; }
        if (dx < 10) return;
        const p = sideScroll(sw.t) ? null : page();
        if (!p) { sw = null; return; }
        sw.p = p; sw.on = true;
        sw.el = p.el ? p.el() : null;
        if (sw.el) { sw.tr = sw.el.style.transition; sw.css = getComputedStyle(sw.el).transition; sw.el.style.transition = "none"; }
      }
      const x = Math.max(0, dx);
      if (sw.el) sw.el.style.translate = `${Math.round(x * 0.5)}px 0`;
      showArrow(x / GO);
    }, { passive: true, capture: true });
    document.addEventListener("touchend", (e) => {
      if (!sw) return;
      const t = e.changedTouches && e.changedTouches[0];
      end(!!t && sw.on && t.clientX - sw.x >= GO);
    }, { passive: true, capture: true });
    document.addEventListener("touchcancel", () => end(false), { passive: true, capture: true });
  }

  // Shared links (#pin=, #trail=, #route=, #trip=, #live=, #sport=) tapped in Messages, mail or a browser open the app
  // instead of the website (iPhone: Associated Domains + .well-known/apple-app-site-association; Android: App Links +
  // .well-known/assetlinks.json; both filled in by pages.yml). The app always starts on the home page, so go to the
  // link's own address and load it fresh, so each page's own "opened from a link" code shows the spot, trail or trip.
  const LinkApp = plugin("App"), DONE = "tf:appLink";
  const open = (raw, launch) => {
    let u;
    try { u = new URL(raw); } catch { return; }
    if (u.protocol !== "https:" || !/^(www\.)?trailfinderapp\.ca$/.test(u.hostname)) return;
    const to = (/^https?:$/.test(location.protocol) ? location.origin : "https://trailfinderapp.ca") + u.pathname + u.search + u.hash;
    // The app's start address stays the same for as long as it runs: act on it once. And the same link can arrive
    // twice when the app starts from it (start address + its open event): act once on that too.
    const get = (k) => { try { return JSON.parse(sessionStorage.getItem(k) || "null"); } catch { return null; } };
    const put = (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch {} };
    const last = get(DONE), started = get(DONE + "Start");
    if (launch) put(DONE + "Start", to);
    if ((launch && started === to) || (last && last.url === to && Date.now() - last.t < 15000)) return;
    put(DONE, { url: to, t: Date.now() });
    if (to === location.href) return;
    if (u.pathname.replace(/index\.html$/, "") !== location.pathname.replace(/index\.html$/, "")) { location.href = to; return; }
    history.replaceState(history.state, "", location.pathname + u.search + u.hash);
    (window.tfReload || (() => location.reload()))();
  };
  if (!window.tfFramed && LinkApp && LinkApp.addListener) {
    try { LinkApp.addListener("appUrlOpen", (e) => open(e && e.url, false)); } catch {}
    try { if (LinkApp.getLaunchUrl) LinkApp.getLaunchUrl().then((r) => r && r.url && open(r.url, true)).catch(() => {}); } catch {}
  }

  // The launch screen goes once the map has drawn: its first picture, the phone's own map drawn under the page
  // ("tf:mapdrawn", native-map.js) or the page's load, and at most 1.2 s after the page and its scripts are ready. The
  // load alone waits for every map picture, and one left hanging (a connection after a page crash: 15.5 s on a tester's
  // iPhone, 2026-12-04; 4.8 s on alex's iPhone the same day) kept the launch screen up until the app's own 3 s limit
  // (alex 2026-12-07: "The 2sec roule apply for everything").
  let hidden = false;
  const hide = () => { if (hidden) return; hidden = true; try { Splash.hide({ fadeOutDuration: 200 }); } catch {} };
  if (document.readyState === "complete") hide();
  else {
    addEventListener("load", hide, { once: true });
    window.addEventListener("tf:mapdrawn", () => requestAnimationFrame(hide), { once: true });
    // Winter's squares are drawn by the page (no "load" of their own): the launch screen stayed 1.2 s over a map that was
    // there (alex's recording 2026-12-29, 22:38). Two frames on, so they're on the screen.
    const pic = () => requestAnimationFrame(() => requestAnimationFrame(hide));
    if (window.tfFlatPic) pic(); else window.addEventListener("tf:flatpic", pic, { once: true });   // (drawn before this script ran)
    const tile = (e) => { const t = e.target; if (t && t.classList && t.classList.contains("leaflet-tile")) { document.removeEventListener("load", tile, true); requestAnimationFrame(hide); } };
    document.addEventListener("load", tile, true);
    const ready = () => setTimeout(hide, 1200);
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ready, { once: true }); else ready();
  }
})();
