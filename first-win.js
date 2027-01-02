// First answer card (alex 2026-12-12, simpler first minutes: "one first win per sport, one card, one tap"). On a new
// device's first 3 opens, one card shows the sport's main answer for where you are, with its source and when it was
// updated, and one button opens the rest. Closed (✕) or its button tapped, it never comes back (tf:fw.done). Only a
// device that came through the welcome gets it (welcome.js writes tf:fw).
//  - Phones: just above the sheet on the plain map (alex 2026-12-06 kept the Map tab to the sheet's handle; this card
//    is the only extra, and only on those first opens). It hides while the sheet is raised, a window is open, or the
//    person is recording or planning. Computers: at the top of the sport panel. Skiing on a computer gets none: the
//    panel already shows the avalanche forecast at the top (no repeats).
//  - Never a pop-up and nothing waits for it: the map shows first, the card fills in when its data comes, and a sport
//    with nothing to say (no forecast, no data, too far out) shows no card.
//  - In each sport's own words, facts and sources only (liability rules): Skiing = Avalanche Canada's ratings exactly
//    as given (winter.js tfSki.avyToday), MTB = today's loam, snow or frozen-ground estimate (index.html's Today line),
//    Fishing = the waters near you by fresh stocking and river flow (fishing.js todayTop), Hiking = a hike near you and its likely trail condition
//    (hike.js todayPicks), Hunting = your zone, with the spot's rules one tap away (the spot card leads with any
//    closure or no-shooting area), Adventure moto = set up your bike, or the rain where you are (moto Today line).
(() => {
  "use strict";
  if (window.tfFirstWin || !document.getElementById("panel")) return;
  const KEY = "tf:fw", MAX_OPENS = 3;
  const get = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return { done: true }; } };
  const put = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} };
  const st = get();
  // A shared link opens its own thing; tests (?nowelcome) see the card only with ?firstwin.
  const testOff = /[?&]nowelcome\b/.test(location.search) && !/[?&]firstwin\b/.test(location.search);
  // A language switch reloads the page but isn't a new open (alex's recording 2026-12-18): no card, and no open counted.
  const switched = !!(window.tfLang && window.tfLang.switched);
  if (st.done || (st.n || 0) >= MAX_OPENS || /^#\w+=/.test(location.hash) || testOff || switched) { window.tfFirstWin = { on: false }; return; }
  const phoneMQ = matchMedia("(max-width: 760px)");
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const ln = (e, n) => { const h = window.tfLine ? window.tfLine(e, n) : ""; return /^<svg/.test(h) ? h : ""; };   // a line drawing, never the emoji itself
  const sportOf = () => ($("sport") && $("sport").value) || "mtb";
  const hm = (t) => new Date(t).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit" });
  const dayHm = (t) => { if (!(Date.parse(t) > 0)) return ""; const d = new Date(t), today = new Date().toDateString() === d.toDateString(); return `${today ? "today" : d.toLocaleDateString("en-CA", { weekday: "short" })} ${hm(t)}`; };
  const until = (fn, ms) => new Promise((ok) => { const t0 = Date.now(); const go = () => { let v = null; try { v = fn(); } catch {} if (v) ok(v); else if (Date.now() - t0 > ms) ok(null); else setTimeout(go, 400); }; go(); });
  const timeout = (p, ms) => Promise.race([Promise.resolve(p).catch(() => null), new Promise((ok) => setTimeout(() => ok(null), ms))]);
  // Where you are (your location), else the middle of the map; .you says which.
  const where = () => {
    const T = window.tfToday, you = T && T.you ? T.you() : null;
    if (you) { const ll = [you.lat != null ? you.lat : you[0], you.lng != null ? you.lng : you.lon != null ? you.lon : you[1]]; ll.you = true; return ll; }
    const m = window.tfLeaflet, c = m && m.getCenter ? m.getCenter() : null;
    return c ? [c.lat, c.lng] : null;
  };
  const km = (d) => (window.tfUnits && window.tfUnits.imp() ? window.tfUnits.km(d) : d < 1 ? `${Math.round(d * 1000)} m` : d < 10 ? `${d.toFixed(1)} km` : `${Math.round(d)} km`);
  // The same "no rating" words as the Today card (today.js), each reason its own: nothing reads as an all-clear.
  const NONE = {
    area: "No avalanche forecast covers this spot, so no danger rating is shown. That says nothing about the avalanche danger here.",
    forecast: "There is no avalanche rating for today here, so none is shown.",
    later: "The avalanche forecast here is now for the next day, so no rating is shown for today.",
    old: "The last avalanche forecast here has run out, so no rating is shown. Check avalanche.ca.",
    early: "Avalanche Canada's early season bulletin here gives no danger rating.",
  };
  const NONE_JP = {
    forecast: "The Japan Avalanche Network has no danger rating here right now, so none is shown.",
    later: "The Japan Avalanche Network's bulletin here is now for the next day, so no rating is shown for today.",
    old: "The last avalanche bulletin here has run out, so no rating is shown. Check nadare.jp.",
    early: "The Japan Avalanche Network gives no danger rating here today.",
  };
  const nowLine = (id) => { const el = $(id); return el && !el.hidden && el.textContent.trim() ? el : null; };
  const openToday = (sp) => {
    if (sp === "mtb") { if (window.tfTodayOpen) window.tfTodayOpen(); return; }
    if (phoneMQ.matches && $("peekToday")) { $("peekToday").click(); return; }
    const el = $({ ski: "skNow", hunt: "hnNow", fish: "fsNow", moto: "mtNow", hike: "hkNow" }[sp]); if (el) el.click();
  };

  // ---------- each sport: { title, icon, body (html), src (text), go: [label, run] } or null ----------
  const SPORTS = {
    async ski(ll) {
      if (!phoneMQ.matches) return null;   // the computer's panel already leads with the forecast
      // The rating where you are, never the map's middle (it can be another forecast area): waits a little for the location.
      if (!ll.you) { const w = await until(() => { const x = where(); return x && x.you ? x : null; }, 15000); if (!w) return null; ll = w; }
      const a = await until(() => window.tfSki && window.tfSki.avyToday, 8000) ? await timeout(window.tfSki.avyToday(ll[0], ll[1]), 8000) : null;
      // Nothing when it didn't load (no signal) or the example forecast is on: better no card than a wrong line.
      if (!a || a.none === "example" || a.none === "load") return null;
      const owner = a.jp ? "Japan Avalanche Network" : "Avalanche Canada";
      // Japan's bulletin isn't a forecast (winter.js): its own title.
      const title = a.jp ? "Avalanche bulletin today" : "Avalanche forecast today";
      // until: also a "now for the next day" note ends at midnight where the area is (code review 2027-01-01).
      if (a.none) return { title, icon: "⛷", grey: true, until: a.until || null,
        body: `<span>${esc((a.jp && NONE_JP[a.none]) || NONE[a.none] || (a.jp ? NONE_JP.forecast : NONE.forecast))}</span>`,
        src: a.area ? `${owner}, ${a.area}` : owner, go: ["Full forecast", () => openToday("ski")] };
      // A saved copy says so on its own line, as the Today card does. until: the card is taken off when the bulletin runs out.
      const iss = a.issued ? dayHm(a.issued) : "";
      return { title, icon: "⛷", until: a.until || null,
        body: `<span class="fw-avy">${a.bands.map((b) => `<span><i style="background:${esc(b.color)}"></i><span>${esc(b.name)}</span>: <b>${esc(b.label)}</b></span>`).join("")}</span>${a.stale ? `<small>Saved copy: a newer forecast may be out. Check ${a.jp ? "nadare.jp" : "avalanche.ca"}.</small>` : ""}`,
        src: `${a.jp ? owner : a.owner || owner}, ${a.area}${iss ? `, issued ${iss}` : ""}`,
        go: ["Full forecast", () => openToday("ski")] };
    },
    async mtb() {
      if (!phoneMQ.matches) return null;   // the computer's panel already shows the Today line (no repeats)
      const el = await until(() => { const p = $("peekToday"); return p && !p.hidden && p.textContent.trim() ? p : null; }, 9000);
      if (!el) return null;
      const box = document.createElement("div"); box.innerHTML = el.innerHTML;
      [...box.children].forEach((c) => { if (/Where to ride today/.test(c.textContent)) c.remove(); });
      // The line itself names its source and time: a second one under it said another source (Environment Canada's snow,
      // then "Open-Meteo soil and snow models", new-person walk 2026-12-28).
      return { title: "Trail conditions here today", icon: "🚵", body: box.innerHTML, src: "", go: ["Where to ride today", () => openToday("mtb")] };
    },
    async fish() {
      // The Fish page's top, where these waters are listed: the Today line's own tap goes down to Conditions, past them.
      const list = () => { const t = document.querySelector('#tabbar [data-nav="fish"]'); if (phoneMQ.matches && t) t.click(); else if (window.tfPanelScrollTo && $("fsToday")) window.tfPanelScrollTo($("fsToday")); };
      const F = await until(() => window.tfFish && window.tfFish.trip && window.tfFish.trip.todayTop ? window.tfFish.trip : null, 9000);
      // Drawn once, so it waits for the stocking and river files, the readings and each water's closed-today check
      // (asked once, right away, it was often too early and no card came, 2026-12-28); after 10 s, with what is in.
      const t0 = Date.now(), top = F ? await until(() => { const t = F.todayTop(3, true); return t && (t.settled || Date.now() - t0 > 10000) ? t : null; }, 12000) : null;
      if (!top || !top.list || !top.list.length) return null;
      // Rivers: when the oldest gauge reading shown was taken (rule 9).
      const at = Math.min(...top.list.map((x) => Date.parse(x.at)).filter((x) => x > 0));
      return { title: "Waters near you today", icon: "🎣",
        body: top.list.map((x) => `<span class="fw-w"><b>${esc(x.name)}</b>${x.d != null ? ` <span>${esc(km(x.d))}</span>` : ""}${x.why ? ` <small>${esc([].concat(x.why).filter(Boolean)[0] || "")}</small>` : ""}</span>`).join(""),
        src: "Ranked by fresh stocking and river flow, from the province's stocking reports and the river gauges" + (isFinite(at) ? `, read ${dayHm(new Date(at).toISOString())}` : ""), go: ["See them", list] };
    },
    async hike() {
      const H = await until(() => window.tfHike && window.tfHike.todayPicks ? window.tfHike : null, 9000);
      // Asked once, after the Hiking page's own Today line has filled (its hikes and weather are in by then): each ask
      // reads the weather for the nearest hikes, so it is never repeated in a loop.
      if (H) await until(() => nowLine("hkNow"), 15000);
      const list = H ? await timeout(H.todayPicks(1), 9000) : null;
      if (!list || !list.length) return null;
      const h = list[0];
      return { title: "A hike near you today", icon: "🥾",
        body: `<span><b>${esc(h.name)}</b>${h.d != null ? ` ${esc(km(h.d))}` : ""}</span>${[].concat(h.why || []).filter(Boolean).map((w) => `<small>${esc(w)}</small>`).join("")}`,
        src: `Snow and trail condition: weather models, an estimate, checked ${hm(Date.now())}; closures from the parks' feeds`, go: ["Open the hike", () => { try { h.open(); } catch {} }] };
    },
    async hunt(ll) {
      // Your zone only where you are, never the zone at the map's middle: waits a little for the location.
      if (!ll.you) { const w = await until(() => { const x = where(); return x && x.you ? x : null; }, 15000); if (!w) return null; ll = w; }
      const H = await until(() => window.tfHunt && window.tfHunt.trip && window.tfHunt.trip.seasonsAt ? window.tfHunt.trip : null, 9000);
      const zones = H ? await timeout(H.seasonsAt(ll[0], ll[1]), 9000) : null;
      if (!zones || !zones.length) return null;
      // Phones: tfHunt.openAt, not the trip's: it raises the sheet to the card (the button did nothing you could see).
      // The zone only: whether this very spot is in a park, town or closure is on its card, which leads with it.
      return { title: "Your hunting zone", icon: "🦌",
        body: `<span><b>${esc(zones.map((z) => z.label).join(" / "))}</b></span><small>This spot's seasons today, closures and no-shooting areas are on its card.</small>`,
        src: zones[0].src, go: ["Rules here", () => { const open = phoneMQ.matches && window.tfHunt.openAt ? window.tfHunt.openAt : H.openAt; if (open) open(ll[0], ll[1]); }] };
    },
    async moto() {
      if (!phoneMQ.matches) return null;   // the computer's panel already shows today's line and the bike button (no repeats)
      let bikes = []; try { bikes = JSON.parse(localStorage.getItem("tf:motoBikes")) || []; } catch {}
      if (!bikes.length) return { title: "Roads graded for your bike", icon: "🏍", body: `<span>Set up your bike and the roads around you are coloured for it: likely fine, hard, or not for it (an estimate).</span>`, src: "Road surface: OpenStreetMap and provincial road data", go: ["Set up my bike", () => $("mtBike") && $("mtBike").click()] };
      // The real line only: not "Checking today's dirt…", and no card when there's no forecast right now.
      const el = await until(() => { const x = nowLine("mtNow"); return x && x.querySelector("b") ? x : null; }, 9000);
      if (!el) return null;
      return { title: "Today here", icon: "🏍", body: el.innerHTML, src: `Weather models, an estimate, checked ${hm(Date.now())}`, go: ["Today's roads and rides", () => openToday("moto")] };
    },
  };

  // ---------- the card ----------
  const css = document.createElement("style");
  css.textContent = `
#fwCard { z-index: 640; background: var(--panel); color: var(--fg); border-radius: 16px; box-sizing: border-box; padding: 12px 12px 10px; display: grid; grid-template-columns: 30px minmax(0, 1fr) auto; column-gap: 10px; align-items: start; font: inherit; }
#fwCard[hidden] { display: none; }
#fwCard .fw-ic { grid-row: span 4; display: flex; justify-content: center; padding-top: 2px; }
#fwCard .fw-t { font-size: 1.02rem; font-weight: 800; align-self: center; }
#fwCard .fw-x { grid-column: 3; grid-row: 1; border: 0; background: none; color: var(--muted); width: 36px; height: 36px; margin: -8px -6px 0 0; border-radius: 50%; cursor: pointer; display: flex; align-items: center; justify-content: center; }
#fwCard .fw-v { grid-column: 2 / 4; display: flex; flex-direction: column; gap: 3px; font-size: .93rem; line-height: 1.35; margin-top: 2px; }
#fwCard .fw-v small { color: var(--muted); font-size: .82rem; }
#fwCard .fw-v .now-src, #fwCard .fw-w small { display: block; }
#fwCard .fw-w span { white-space: nowrap; }
#fwCard.grey .fw-v { color: var(--muted); }
#fwCard .fw-avy { display: flex; flex-direction: column; gap: 2px; }
#fwCard .fw-avy i { display: inline-block; width: 11px; height: 11px; border-radius: 3px; margin-right: 6px; vertical-align: -1px; border: 1px solid rgba(0,0,0,.25); }
#fwCard .fw-v .dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 5px; vertical-align: 0; }
#fwCard .fw-s { grid-column: 2 / 4; color: var(--muted); font-size: .78rem; margin-top: 4px; line-height: 1.3; }
#fwCard .fw-go { grid-column: 2 / 4; justify-self: start; margin-top: 9px; border: 0; border-radius: 10px; background: var(--cta); color: var(--cta-fg); font: inherit; font-weight: 800; padding: 9px 14px; min-height: 40px; cursor: pointer; }
@media (max-width: 760px) {
  #fwCard { position: fixed; left: 10px; right: 10px; bottom: calc(var(--sheet-vis, 0px) + 10px); box-shadow: 0 6px 24px rgba(0,0,0,.28); }
  body.fw-on .leaflet-bottom, body.fw-on .maplibregl-ctrl-bottom-left, body.fw-on .maplibregl-ctrl-bottom-right { bottom: calc(var(--sheet-vis, 0px) + var(--fwH, 0px) + 10px); }
  /* #map3d: map3d.js's own rule is stronger, and the card hid Skiing's Winter button (2026-12-28) */
  body.fw-on #map3d .maplibregl-ctrl-bottom-right { bottom: min(calc(var(--sheet-vis, 0px) + var(--fwH, 0px) + 10px), max(0px, calc(100% - 330px))); }
  body.fw-on .map-tools #locate { bottom: max(calc(var(--sheet-vis, 0px) + var(--fwH, 0px) + 54px), var(--locate-clear, 0px)); }
}
@media (min-width: 761px) { #fwCard { position: static; border: 1px solid var(--line); margin: 8px 12px; } }`;
  document.head.append(css);

  let card = null, fillSeq = 0, counted = false, shownFor = null, ro = null, tick = 0;
  function build() {
    card = document.createElement("section");
    card.id = "fwCard"; card.hidden = true;
    card.setAttribute("role", "region"); card.setAttribute("aria-label", "Today here");
    card.addEventListener("click", (e) => {
      if (e.target.closest(".fw-x")) { finish(); return; }
      const g = e.target.closest("#fwGo");
      if (g && card.tfGo) { const run = card.tfGo; finish(); try { run(); } catch {} }
    });
    if (phoneMQ.matches) (document.querySelector(".app") || document.body).append(card);   // inside .app: its --sheet-vis places it
    else { const b = document.querySelector("#panel .brand"); if (b) b.after(card); else $("panel").prepend(card); }
    if (window.ResizeObserver) { ro = new ResizeObserver(() => document.body.style.setProperty("--fwH", `${card.offsetHeight}px`)); ro.observe(card); }
  }
  function finish() {
    put({ ...get(), done: true });
    if (card) card.remove();
    document.body.classList.remove("fw-on");
    window.tfFirstWin.on = false;
    mos.forEach((m) => m.disconnect());
    if (ro) ro.disconnect();
    removeEventListener("resize", soon); window.removeEventListener("tf:sport", onSport); document.removeEventListener("visibilitychange", check);
    clearInterval(tick);
    document.dispatchEvent(new CustomEvent("tf:fwdone"));   // tips.js: a one-time tip may show now
  }
  // Shown only on the plain map: the sheet down (phones), no window open, not recording or planning.
  function canShow() {
    if (!card || !card.tfReady) return false;
    if (document.querySelector("dialog[open]") || document.querySelector(".app.riding, .app.planning")) return false;
    // The Map tab only: from Saved, Offline maps lowers the sheet too, with its own box over the map.
    if (phoneMQ.matches) { const p = $("panel"), top = p ? p.getBoundingClientRect().top : 0; if (top < innerHeight - 260 || !document.querySelector('#tabbar [data-nav="map"][aria-current="true"]')) return false; }
    return true;
  }
  function sync() {
    const on = canShow();
    if (card) card.hidden = !on;
    document.body.classList.toggle("fw-on", on && phoneMQ.matches);
    if (on && card.tfFor !== shownFor) {
      shownFor = card.tfFor;
      if (!counted) { counted = true; put({ ...get(), n: (get().n || 0) + 1 }); }
      // Counted as the first answer once it has been on screen 3 s (not one closed at a glance).
      const sp = card.tfFor;
      setTimeout(() => { if (card && card.isConnected && !card.hidden && card.tfFor === sp && window.tfUse) window.tfUse("view", `First answer card: ${sp}`); }, 3000);
    }
  }
  async function fill() {
    if (!window.tfFirstWin.on) return;
    const seq = ++fillSeq, sp = sportOf(), f = SPORTS[sp], ll = where();
    if (card) { card.tfReady = false; sync(); }
    if (!f || !ll) return;
    let r = null;
    try { r = await f(ll); } catch { r = null; }
    if (seq !== fillSeq || sp !== sportOf() || !window.tfFirstWin.on) return;
    if (!r) return;
    if (!card) build();
    card.className = r.grey ? "grey" : "";
    card.innerHTML = `<span class="fw-ic" aria-hidden="true">${ln(r.icon, 26)}</span><span class="fw-t">${esc(r.title)}</span><button type="button" class="fw-x" aria-label="Close"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button><span class="fw-v">${r.body}</span>${r.src ? `<span class="fw-s">${esc(r.src)}</span>` : ""}${r.go ? `<button type="button" class="fw-go" id="fwGo">${esc(r.go[0])} ›</button>` : ""}`;
    card.tfGo = r.go ? r.go[1] : null;
    card.tfFor = sp; card.tfReady = true; card.tfDay = new Date().toDateString(); card.tfUntil = r.until || null;
    sync();
  }

  window.tfFirstWin = { on: true, close: finish };
  // Never yesterday's answer: a new day, or a bulletin that ran out (Skiing), and the card is read again (the app can
  // stay open overnight and come back without a reload; today.js refreshIfOld had the same bug, 2026-11-27).
  const old = () => !!card && card.tfReady && (card.tfDay !== new Date().toDateString() || (card.tfUntil && Date.now() >= card.tfUntil));
  function check() { if (document.visibilityState !== "hidden" && old()) fill(); }
  const onSport = () => setTimeout(fill, 300);
  let syncQ = 0;
  const mos = [];
  const soon = () => { if (!syncQ) syncQ = requestAnimationFrame(() => { syncQ = 0; sync(); }); };
  // After the terms and the welcome (a brand-new device), a moment after the map: nothing here holds it up.
  const start = () => {
    if (window.tfTerms && window.tfTerms.pending) { document.addEventListener("tf:terms", () => setTimeout(start, 300), { once: true }); return; }
    if (window.tfWelcome && window.tfWelcome.pending) { document.addEventListener("tf:welcomed", () => setTimeout(start, 600), { once: true }); return; }
    // Only a device that came through the welcome (it writes tf:fw): not one that used the app before this card existed.
    if (localStorage.getItem(KEY) == null) { window.tfFirstWin.on = false; return; }
    fill();
    window.addEventListener("tf:sport", onSport);
    document.addEventListener("visibilitychange", check);
    tick = setInterval(check, 60000);   // one cheap date compare a minute, only while the card is in use
    // Only what can hide it: a window opening (open), the sheet moving (#panel), recording or planning (.app). Never the
    // whole page's styles, which change on every frame of a map move.
    mos.push(new MutationObserver(soon), new MutationObserver(soon), new MutationObserver(soon), new MutationObserver(soon));
    mos[0].observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"] });
    if ($("panel")) mos[1].observe($("panel"), { attributes: true, attributeFilter: ["style", "class"] });
    if (document.querySelector(".app")) mos[2].observe(document.querySelector(".app"), { attributes: true, attributeFilter: ["class"] });
    if ($("tabbar")) mos[3].observe($("tabbar"), { subtree: true, attributes: true, attributeFilter: ["aria-current"] });
    addEventListener("resize", soon);
  };
  if (document.readyState === "complete") setTimeout(start, 800); else addEventListener("load", () => setTimeout(start, 800), { once: true });
})();
