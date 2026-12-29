// One-time tips and folded Layers groups for a new device (alex 2026-12-12, simpler first minutes: "short tips in place,
// only once" and "fewer things on the first screen"). Only a device that came through the welcome gets them
// (welcome.js writes tf:tips and tf:lmFold); devices that used the app before see the app as it was.
//  - Tips: one short line next to what it is about, shown the first time it matters, at most one per open, gone on any
//    tap or after 8 s, never again (tf:tips.seen). They carry what the welcome's old "What you'll see" screen said: the
//    sport's own tap (each sport's words), Key (what the colours mean) and Layers (where the sport's switches are).
//    Never over the first answer card (first-win.js), a window, Layers, the raised sheet, recording or planning.
//    "Show tips again" in How it works starts them over.
//  - Layers: the weather switches (Radar, Clouds, Smoke, Sun and shade) and the general "Show on the map" list start
//    folded under their heading, so the sport's own switches come first. A group with a switch on is never folded, and
//    one opened stays open (tf:lmFold). Nothing is turned off or removed.
(() => {
  "use strict";
  if (window.tfTips || !document.getElementById("panel")) return;
  const $ = (id) => document.getElementById(id);
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const phoneMQ = matchMedia("(max-width: 760px)");
  const sportOf = () => ($("sport") && $("sport").value) || "mtb";
  const testOff = /[?&]nowelcome\b/.test(location.search) && !/[?&]tips\b/.test(location.search);

  // ---------- Layers: Weather and Show on the map folded for a new device ----------
  const menu = $("layersMenu");
  const css = document.createElement("style");
  css.textContent = `
#layersMenu .lm-fold { display: flex; align-items: center; justify-content: space-between; width: 100%; min-height: 40px; margin: 4px 0 0; padding: 0 2px; border: 0; background: none; box-shadow: none; color: var(--muted); font: inherit; font-size: .72rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; cursor: pointer; text-align: left; }
#layersMenu .lm-fold::after { content: ""; width: 7px; height: 7px; border-right: 2px solid currentColor; border-bottom: 2px solid currentColor; transform: rotate(45deg); margin: -3px 6px 0 0; transition: transform .15s; }
#layersMenu .lm-fold[aria-expanded="false"]::after { transform: rotate(-45deg); margin-top: 0; }
#layersMenu .lm-style > .lm-fold { order: 2; }
#layersMenu .lm-folded { display: none !important; }
#tfTip { position: fixed; z-index: 1300; max-width: min(300px, calc(100vw - 24px)); box-sizing: border-box; padding: 9px 12px; border-radius: 12px; background: var(--forest, #1f3b2d); color: #fff; font: inherit; font-size: .88rem; line-height: 1.35; box-shadow: 0 6px 20px rgba(0,0,0,.3); pointer-events: none; opacity: 0; transition: opacity .2s; }
#tfTip.on { opacity: 1; }
#tfTip::before { content: ""; position: absolute; left: var(--ax, 50%); width: 12px; height: 12px; margin-left: -6px; background: inherit; transform: rotate(45deg); }
#tfTip.up::before { bottom: -5px; }
#tfTip.down::before { top: -5px; }
#tfTip.mid::before { display: none; }`;
  document.head.append(css);
  // Weather: the switches that share Tilt for 3D's list (radar.js, clouds.js, smoke.js, Sun and shade). Show on the map:
  // the general switches. Each gets a heading button that folds it.
  const GROUPS = [
    { id: "weather", label: "Weather", list: () => menu && menu.querySelector(".lm-style > .lm-tilt") },
    { id: "more", head: () => [...(menu ? menu.querySelectorAll(":scope > .lm-head") : [])].find((h) => !h.classList.contains("lm-looks-head") && !h.classList.contains("lm-tools-head") && h.nextElementSibling && (h.nextElementSibling.matches(".lm-overlays") || h.nextElementSibling.matches(".lm-colours"))),
      list: () => { const h = GROUPS[1].head(); let n = h && h.nextElementSibling; while (n && !n.matches(".lm-list.lm-overlays")) n = n.nextElementSibling; return n; } },
  ];
  const lists = {};   // each group's list, kept once its heading is a fold button
  // What a fold hides: the list, and for Show on the map MTB's Trail colours row between the heading and the list.
  const parts = (list) => { const out = [list]; for (let n = list.previousElementSibling; n && !n.classList.contains("lm-fold"); n = n.previousElementSibling) out.push(n); return out; };
  const isOn = (x) => (x.tagName === "INPUT" ? x.checked : x.getAttribute("aria-pressed") === "true");
  // A switch that's on and belongs to this sport (other sports' switches are hidden, some of them left on).
  const anyOn = (list) => [...list.querySelectorAll("button[aria-pressed], input[type=checkbox]")].some((x) => x.id !== "tilt3dBtn" && isOn(x) && !x.hidden && getComputedStyle(x).display !== "none");
  // Only on a new device (welcome.js writes tf:lmFold): devices that used the app before keep Layers as it was.
  function setupFold() {
    if (!menu || !read("tf:lmFold")) return;
    for (const g of GROUPS) {
      if (lists[g.id]) continue;
      const list = g.list();
      if (!list || list.tfFold) continue;
      let btn;
      if (g.head) {   // the heading that's there ("Show on the map") becomes the fold button
        const h = g.head();
        if (!h) continue;
        btn = document.createElement("button");
        btn.type = "button"; btn.className = "lm-fold"; btn.textContent = h.textContent;
        h.replaceWith(btn);
      } else {
        btn = document.createElement("button");
        btn.type = "button"; btn.className = "lm-fold"; btn.textContent = g.label;
        list.before(btn);
      }
      btn.dataset.fold = g.id;
      list.tfFold = btn; lists[g.id] = list;
      btn.addEventListener("click", () => {
        const open = btn.getAttribute("aria-expanded") === "false";
        btn.setAttribute("aria-expanded", String(open));
        parts(list).forEach((x) => x.classList.toggle("lm-folded", !open));
        const f = read("tf:lmFold") || {};
        f[g.id] = open ? 1 : 0; put("tf:lmFold", f);
      });
    }
    paintFold();
  }
  // Folded only on a new device (tf:lmFold written by the welcome), until opened; never while a switch inside is on.
  function paintFold() {
    const f = read("tf:lmFold");
    for (const g of GROUPS) {
      const list = lists[g.id], btn = list && list.tfFold;
      if (!btn) continue;
      const fold = !!f && typeof f === "object" && f[g.id] !== 1 && !anyOn(list);
      btn.setAttribute("aria-expanded", String(!fold));
      parts(list).forEach((x) => x.classList.toggle("lm-folded", fold));
    }
  }
  // Built once the other scripts have put their rows in (radar.js, clouds.js, smoke.js); read again on each Layers open.
  const layersBtn = $("layersBtn");
  if (layersBtn) layersBtn.addEventListener("click", () => { setupFold(); paintFold(); }, true);
  if (document.readyState === "complete") setTimeout(setupFold, 0); else addEventListener("load", () => setTimeout(setupFold, 0), { once: true });

  // ---------- one-time tips ----------
  const TAP = {
    mtb: "Tap a trail for its level, weather and loam estimate.",
    ski: "Tap anywhere on the mountain for its slope angle, aspect and height.",
    hunt: "Tap the map for that spot's zone, open seasons and rules.",
    fish: "Tap a lake or river for its rules, its fish and the last stocking.",
    hike: "Tap a hike for its time, its climb and the estimated snow at the top.",
    moto: "Tap a road for its surface and listed closures.",
  };
  // In order: the sport's own tap first, then Key, then Layers. Each one shows only where its button is on screen.
  const TIPS = [
    { id: () => `tap-${sportOf()}`, text: () => TAP[sportOf()], at: () => document.querySelector(".mapwrap") || $("map"), mid: true },
    { id: () => "key", text: () => "Key: what the map's colours mean.", at: () => [...document.querySelectorAll("details.legend > summary, .fs-keybtn, .hk-keybtn, .hn-keybtn, .mt-keybtn, .sk-keybtn")].find((e) => visible(e)) },   // each sport's own Key button
    { id: () => "layers", text: () => "Layers: turn this sport's map layers on and off.", at: () => layersBtn },
  ];
  // A language switch reloads the page, but it isn't a new open: no tip then (alex's recording 2026-12-18).
  let shownThisOpen = !!(window.tfLang && window.tfLang.switched), tipEl = null, tipTimer = 0;
  const seen = () => { const t = read("tf:tips"); return t && Array.isArray(t.seen) ? t : null; };
  const visible = (el) => { if (!el || !el.isConnected) return null; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight ? r : null; };
  // The map only (flat or 3D): no first answer card (or one still coming), no window, How it works or Layers, the sheet
  // down (phones), not recording, planning, drawing a trail, searching a box or in the photo slider.
  const t0 = Date.now();
  function quiet() {
    const fw = document.getElementById("fwCard");
    if (fw && !fw.hidden) return false;
    // The card may still be on its way (its data hasn't come): wait for it, up to 12 s.
    if (!fw && window.tfFirstWin && window.tfFirstWin.on && Date.now() - t0 < 12000) return false;
    if (document.querySelector("dialog[open]") || document.querySelector(".app.riding, .app.planning, .app.rt-drawing, .mapwrap.ps-on, body.box-on, #about:not([hidden])")) return false;
    if (menu && !menu.hidden) return false;
    if (phoneMQ.matches) { const p = $("panel"), top = p ? p.getBoundingClientRect().top : 0; if (top < innerHeight - 140 || !document.querySelector('#tabbar [data-nav="map"][aria-current="true"]')) return false; }
    // Offline maps' box lies over the map, on a computer too: the tip covered what it saves (2026-12-28).
    if (visible(document.querySelector(".offline-card"))) return false;
    return true;
  }
  function hide() {
    clearTimeout(tipTimer);
    removeEventListener("pointerdown", hide, true); removeEventListener("keydown", hide, true);
    if (!tipEl) return;
    const el = tipEl; tipEl = null;
    el.classList.remove("on"); setTimeout(() => el.remove(), 220);
  }
  function show() {
    const t = seen();
    if (!t || shownThisOpen || tipEl || !quiet()) return false;
    for (const tip of TIPS) {
      const id = tip.id(), text = tip.text();
      if (!text || t.seen.includes(id)) continue;
      const r = visible(tip.at());
      if (!r) continue;
      shownThisOpen = true;
      put("tf:tips", { ...t, seen: [...t.seen, id] });
      tipEl = document.createElement("div");
      tipEl.id = "tfTip"; tipEl.setAttribute("role", "status"); tipEl.textContent = text;
      document.body.append(tipEl);
      const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
      let x, y, cls;
      if (tip.mid) { x = r.left + r.width / 2 - w / 2; y = r.top + r.height * 0.38 - h / 2; cls = "mid"; }
      else if (r.top > innerHeight / 2) { x = r.left + r.width / 2 - w / 2; y = r.top - h - 10; cls = "up"; }
      else { x = r.left + r.width / 2 - w / 2; y = r.bottom + 10; cls = "down"; }
      x = Math.max(12, Math.min(innerWidth - w - 12, x));
      tipEl.style.left = `${x}px`; tipEl.style.top = `${Math.max(8, y)}px`;
      tipEl.style.setProperty("--ax", `${Math.max(14, Math.min(w - 14, r.left + r.width / 2 - x))}px`);
      tipEl.className = cls;
      requestAnimationFrame(() => tipEl && tipEl.classList.add("on"));
      // Any tap or key closes it (and still does what it was for); otherwise it goes after 8 s.
      setTimeout(() => { addEventListener("pointerdown", hide, true); addEventListener("keydown", hide, true); }, 0);
      tipTimer = setTimeout(hide, 8000);
      if (window.tfUse) window.tfUse("view", `Tip: ${id}`);
      return true;
    }
    return false;
  }
  // A few looks after the map is up (and once the first answer card is closed): cheap checks, never a loop.
  function tryLater() { [2500, 7000, 13000, 20000].forEach((ms) => setTimeout(show, ms)); }
  const start = () => {
    if (testOff) return;
    if (window.tfTerms && window.tfTerms.pending) { document.addEventListener("tf:terms", () => setTimeout(start, 300), { once: true }); return; }
    if (window.tfWelcome && window.tfWelcome.pending) { document.addEventListener("tf:welcomed", () => setTimeout(start, 600), { once: true }); return; }
    if (!seen()) return;
    tryLater();
    document.addEventListener("tf:fwdone", () => setTimeout(show, 1500));
  };
  if (document.readyState === "complete") setTimeout(start, 800); else addEventListener("load", () => setTimeout(start, 800), { once: true });

  // How it works: "Show tips again" starts the tips over (they show on the next opens, one at a time).
  document.addEventListener("click", (e) => {
    if (!e.target.closest || !e.target.closest("#tipsAgain")) return;
    put("tf:tips", { seen: [] }); shownThisOpen = false;
    const b = $("tipsAgain"); if (b) b.textContent = "Tips will show again";
  });
  window.tfTips = { show, paintFold };
})();
