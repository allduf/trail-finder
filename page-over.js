// The app's other pages (My rides / My tours, Help, Privacy, Terms, Credits) open over the map, and the map page stays
// as it is under them. alex 2026-12-27, My tours on the iPhone: "When I go back on the map it's like it restarted". "‹ Map" there was a
// link to the map page, so the whole app loaded again: blank for 2 s, first with mountain biking's buttons, then the
// Opened in Skiing row, then the map somewhere else. Now the page sits in a frame in a full-screen dialog, and closing it shows the
// map as it was left: same place, sport, layers and 3D, with a ride still recording.
//
// This file runs on both sides:
// - the map page (index.html): window.tfOver.open("ride.html#rides"), and plain links to those pages open the same way.
//   The browser's Back, Android's Back button and the iPhone's edge swipe (native.js) step back in the page, then close it.
// - a page in the frame (window.tfFramed): its links to the map close it, and it uses the map page's app plugins and
//   usage log. Opened on its own (a link, a new tab), it works as before.
(() => {
  const isMap = (path) => /(^|\/)(index(\.html)?)?$/.test(path);
  const PAGES = /(^|\/)(ride|support|privacy|terms|credits)(\.html)?$/;
  const plain = (e) => !e.defaultPrevented && !e.button && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
  const linkOf = (e) => {
    const a = e.target.closest && e.target.closest("a[href]");
    return a && plain(e) && (!a.target || a.target === "_self") && !a.hasAttribute("download") ? a : null;
  };

  let host = null;
  try { if (parent !== window && parent.tfOver) host = parent; } catch {}

  // ---------- in the frame ----------
  if (host) {
    // The map page itself, reached some other way: close the frame instead of starting a second app in it.
    if (isMap(location.pathname)) { host.tfOver.leave(location.hash); window.stop(); return; }
    window.tfFramed = true;
    window.tfShown = host.tfOver.here(window);   // a promise: this page shows (ride.html reads nothing and syncs nothing before)
    // The apps' plugins answer the main page only: this page uses that page's.
    if (host.Capacitor) window.Capacitor = host.Capacitor;
    window.tfUse = (...a) => { if (host.tfUse) host.tfUse(...a); };
    window.tfUsage = host.tfUsage;
    if (host.tfUseWatch) host.tfUseWatch(window);
    // The room for the status bar and the home bar, as the map page has it: Android gives it to that page only.
    const room = () => {
      const d = host.document, el = d.createElement("div");
      el.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top, 0px);padding-bottom:env(safe-area-inset-bottom, 0px)";
      d.body.append(el);
      const cs = host.getComputedStyle(el), top = cs.paddingTop, bottom = cs.paddingBottom;
      el.remove();
      document.documentElement.style.setProperty("--safe-top", top);
      document.documentElement.style.setProperty("--safe-bottom", bottom);
    };
    room();
    addEventListener("resize", room);
    // A new language, a sign-out: this page loads again now, and the map page when this one closes.
    window.tfReload = () => { host.tfOver.stale(); location.reload(); };
    window.tfToMap = (hash) => host.tfOver.leave(hash || "");
    // What was seen in the frame (#rides, #ride/<id>, Help then Privacy) is remembered by the map page as whole
    // addresses, not in the browser's history, so closing takes one step back however many were seen.
    const seen = host.tfOver.seen;
    const here = () => (location.hash ? location.href : location.href.replace(/#$/, "") + "#");
    const go = (url, gone) => {
      const now = here();
      if (url === now) return;
      if (seen[seen.length - 1] === url) seen.pop(); else if (!gone) seen.push(now);
      location.replace(url);
    };
    // gone: what shows now was deleted, so there is no step back to it.
    window.tfGoHash = (h, gone) => go(location.href.split("#")[0] + (h || "#"), gone);
    // One step back in this page; false when there is none left.
    window.tfFrameStep = () => {
      const d = [...document.querySelectorAll("dialog[open]")].pop();
      if (d) {
        const ev = new Event("cancel", { cancelable: true });
        d.dispatchEvent(ev);
        if (!ev.defaultPrevented && d.open) d.close();
        return true;
      }
      if (window.tfPageStep && window.tfPageStep()) return true;
      if (!seen.length) return false;
      location.replace(seen.pop());
      return true;
    };
    document.addEventListener("click", (e) => {
      const a = linkOf(e);
      if (!a || a.dataset.to) return;   // data-to: Help's own English / Français switch
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin) { a.target = "_top"; return; }   // mail, phone, another site: as from a page of its own
      if (isMap(u.pathname)) { e.preventDefault(); window.tfToMap(u.hash); }
      else if (u.pathname === location.pathname && u.hash) { e.preventDefault(); window.tfGoHash(u.hash); }
      else if (PAGES.test(u.pathname)) { e.preventDefault(); go(u.href + (u.hash ? "" : "#")); }
    }, true);
    return;
  }

  // ---------- the map page ----------
  if (!isMap(location.pathname)) return;
  let dlg = null, frame = null, closing = null, stale = false, back = null, owed = 0, waiting = 0, form = null;
  const seen = [];   // the frame's own steps back
  // An entry left by this page before it was loaded again: nothing is open now.
  if (history.state && history.state.tfOver) history.replaceState(null, "");

  const css = document.createElement("style");
  css.textContent = `#pageOver { position: fixed; inset: 0; width: 100%; height: 100%; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; border-radius: 0; background: var(--bg, #f2efe7); overflow: hidden; }
#pageOver iframe { position: absolute; inset: 0; display: block; width: 100%; height: 100%; border: 0; }
#pageOver:focus { outline: none; }
#pageOver .po-wait { padding: env(safe-area-inset-top, 0px) 12px 0; animation: po-wait .15s .5s both; }
@keyframes po-wait { from { opacity: 0; } }
#pageOver .po-wait button { min-height: 44px; padding: 0 8px; border: 0; background: none; color: var(--accent, inherit); font: inherit; font-weight: 600; outline-offset: -3px; cursor: pointer; }
#pageOver .po-wait p { margin: 12px 8px; }`;
  document.head.append(css);

  const inFrame = () => { try { return frame.contentWindow; } catch { return null; } };
  // My rides ready before its tap: on alex's iPhone in Low Power Mode its page took 2.5 s to come, blank (recording
  // 2027-01-01 8:17 PM). The tab that holds its row (Saved) has it loaded out of sight meanwhile: only the page itself,
  // it reads and sends nothing until it shows. One at a time, let go when that tab closes or the sport changes.
  let warm = null, cur = null, never = false;
  const sportNow = () => { try { return localStorage.getItem("tf:sport"); } catch { return null; } };
  function ready(url) {
    if (dlg || never || typeof HTMLDialogElement === "undefined") return;
    if (warm) { if (warm.sport === sportNow() && warm.ok !== false) return; cool(); }
    warm = make(url);
    warm.sport = sportNow();
    document.body.append(warm.dlg);
  }
  function cool() { if (warm) { warm.dlg.remove(); warm = null; } }
  // Signed in meanwhile: that page read who is signed in when it loaded, so a new one is got ready.
  window.addEventListener("tf:account", () => { if (warm) { const u = warm.url; cool(); ready(u); } });
  function open(url) {
    if (typeof HTMLDialogElement === "undefined") { location.href = url; return; }
    if (dlg) { frame.contentWindow.location.replace(url); return; }
    seen.length = 0;
    back = document.activeElement;
    const path = (u) => new URL(u, location.href).pathname;
    const had = warm && warm.ok !== false && warm.sport === sportNow() && path(warm.url) === path(url) ? warm : null;
    if (!had) cool();
    warm = null;
    const it = cur = had || make(url);
    dlg = it.dlg; dlg.id = "pageOver"; frame = it.frame;
    if (had && had.url !== url) try { frame.contentWindow.location.replace(url); } catch {}
    if (!had) document.body.append(dlg);
    dlg.tabIndex = -1;
    dlg.showModal();
    dlg.focus();   // not the ‹ Map under the frame, which would flash its ring
    if (it.ok) frame.focus();
    it.show();
    // A step back asked for just before (the sheet closing, the last page over the map) and not landed yet: this page's entry
    // goes on once it has, or that step closed the page, and the next one left the app (2026-12-30).
    if (late() || (window.tfNavPending && window.tfNavPending())) waiting = Date.now(); else put();
  }
  function make(url) {
    const dlg = document.createElement("dialog"), frame = document.createElement("iframe"), it = { url, dlg, frame };
    it.shown = new Promise((ok) => { it.show = ok; });
    frame.allow = "geolocation; web-share; clipboard-write; screen-wake-lock";
    // Under the frame until its page shows, so a slow or missing page always leaves a way back to the map.
    const wait = document.createElement("div");
    wait.className = "po-wait";
    wait.innerHTML = `<button type="button">‹ Map</button><p role="status" hidden>Couldn't load this page. Try again with signal.</p>`;
    wait.querySelector("button").addEventListener("click", () => shut(""));
    frame.addEventListener("load", () => {
      let ok = false;
      try { ok = !!frame.contentWindow.tfFramed; frame.title = frame.contentDocument.title; } catch {}
      it.ok = ok;
      wait.hidden = ok;
      frame.style.display = ok ? "" : "none";
      wait.querySelector("p").hidden = ok;
      if (dlg.open) (ok ? frame : wait.querySelector("button")).focus();
    });
    // Out of sight until its page starts: an empty frame is a white sheet in dark mode.
    frame.style.visibility = "hidden";
    it.here = () => { wait.hidden = true; frame.style.visibility = ""; return it.shown; };
    frame.src = url;
    dlg.append(wait, frame);
    // Escape, and Android's Back button (native.js sends a dialog "cancel").
    dlg.addEventListener("cancel", (e) => { e.preventDefault(); if (!step()) shut(null); });
    dlg.addEventListener("keydown", (e) => { if (e.key === "Escape") e.stopPropagation(); });
    // A browser may close it without asking. (The one closed before says so late on a busy computer: not this one's.)
    dlg.addEventListener("close", () => { if (over() === dlg && !closing) shut(null); });
    return it;
  }
  const over = () => dlg;
  const late = () => !!owed && Date.now() - owed < 20_000;
  const put = () => { waiting = 0; history.pushState({ tfOver: 1 }, ""); };
  const step = () => { const w = inFrame(); try { return !!(w && w.tfFrameStep && w.tfFrameStep()); } catch { return false; } };

  // hash: what the page asks of the map ("" for ‹ Map, "#showride=..."), null for a step back.
  function shut(hash) {
    if (!dlg || closing) return;
    if (waiting) { waiting = 0; finish(hash); return; }   // no entry of its own yet
    let timer = 0;
    closing = () => { clearTimeout(timer); closing = null; finish(hash); };
    // A step back that takes longer: close now, and let it pass when it comes.
    timer = setTimeout(() => { if (!closing) return; if (history.state && history.state.tfOver) { owed = Date.now(); setTimeout(() => { if (window.tfNavSync) window.tfNavSync(); }, 20_100); } closing(); }, 300);
    history.back();   // its entry goes first, so the map page's own entry is the current one again
  }
  function finish(hash) {
    waiting = 0;
    const w = inFrame();
    let hard = stale;
    try { hard = hard || !!(w && w.tfFrameBusy && w.tfFrameBusy()); } catch {}
    // This page is out of date (language, sign-out), or a ride records in the frame: the map page loads again and
    // carries on with it, as before.
    if (hard) { if (hash) history.replaceState(null, "", location.pathname + location.search + hash); location.reload(); return; }
    // Signed in there: the map page takes the sign-in too.
    try { const A = window.tfAccount; if (w && w.tfAccount && w.tfAccount.user && A && !A.user && A.load) { A.over = true; A.load(); } } catch {}
    // Read from Create an account (its Privacy and Terms links): ‹ Map goes back to the half-filled form.
    if (hash != null && !(hash === "" && form && form.open)) toMap(hash);
    form = null;
    const d = dlg;
    dlg = frame = null;
    if (d.open) d.close();
    d.remove();
    if (back && back.isConnected && back.focus) back.focus({ preventScroll: true });
    back = null;
    window.dispatchEvent(new CustomEvent("tf:over-closed"));   // rides may have been added, changed or deleted
  }
  function toMap(hash) {
    // What else was open over the map (My hunts, Add a trail) goes first.
    for (const d of [...document.querySelectorAll("dialog[open]")].reverse()) {
      if (d === dlg) continue;
      const ev = new Event("cancel", { cancelable: true });
      d.dispatchEvent(ev);
      if (!ev.defaultPrevented && d.open) d.close();
    }
    const m = hash.match(/^#(\w+)(?:=(.+))?$/), what = m ? m[1] : "";
    let id = "";
    try { id = m && m[2] ? decodeURIComponent(m[2]) : ""; } catch {}
    if (what === "showride" && window.tfRideShow) window.tfRideShow.show(id);
    else if (what === "myhunts" && window.tfPoints && document.getElementById("sport").value === "hunt") window.tfPoints.openLog("hunts");
    else if (what === "addtrail" && window.tfRiderTrails && window.tfRiderTrails.fromLink) window.tfRiderTrails.fromLink(id);
    else if (what === "folders") window.dispatchEvent(new CustomEvent("tf:open-folders", { detail: { handled: false } }));
    else {
      // ‹ Map says map: Saved, Record or You goes down and the map shows. A trail's card stays as it was left.
      const tab = document.querySelector('#tabbar [data-nav="map"]'), panel = document.getElementById("panel");
      if (tab && tab.offsetParent && tab.getAttribute("aria-current") !== "true" && !(panel && panel.classList.contains("detail-open"))) tab.click();
    }
  }

  // Before index.html's own steps back: the entries of a page over the map are not its business.
  window.addEventListener("popstate", (e) => {
    if (closing) { e.stopImmediatePropagation(); closing(); return; }
    const ours = late(), over = !!(e.state && e.state.tfOver);
    owed = 0;
    // Nothing landed in 20 s: this one is the person's own Back, and closes the page as below.
    if (waiting && Date.now() - waiting < 20_000) { if (ours) e.stopImmediatePropagation(); put(); return; }   // not ours: index.html's own step, which it notes
    if (ours) {
      e.stopImmediatePropagation();
      if (dlg) { if (!over) put(); } else if (over) { owed = Date.now(); history.back(); } else if (window.tfNavSync) window.tfNavSync();
      return;
    }
    if (dlg) {
      e.stopImmediatePropagation();
      if (step()) put(); else finish(null);
      return;
    }
    if (over) { e.stopImmediatePropagation(); owed = Date.now(); history.back(); }   // Forward to a page closed since
  }, true);
  document.addEventListener("click", (e) => {
    const a = linkOf(e);
    if (!a) return;
    const u = new URL(a.href, location.href);
    if (u.origin === location.origin && PAGES.test(u.pathname)) { e.preventDefault(); form = a.closest(".acct-legal") ? a.closest("dialog") : null; open(a.getAttribute("href")); }
  });
  // Which frame is asking: the one that shows, or the one kept ready.
  // A page still saved from before says no window, and wouldn't wait to be shown: none of those is kept ready.
  const here = (w) => {
    if (w && warm && warm.frame.contentWindow === w) return warm.here();
    if (!w && warm) { never = true; cool(); }
    return dlg && cur ? cur.here() : undefined;
  };
  window.tfOver = { open, ready, cool, seen, here, leave: (hash) => shut(hash || ""), stale: () => { stale = true; }, isOpen: () => !!dlg, busy: () => !!dlg || late() };
})();
