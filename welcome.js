// First-open welcome (alex, 2026-10-27: testers stay a minute or two and never search or save). A brand-new device gets
// two short screens before anything else (alex 2026-12-12, simpler first minutes): "What do you do?" (pick your sports,
// main first) and allow location, in the main sport's own words. What the map shows comes after, once, in place (tips.js);
// notifications are offered later (after a save, in each sport's Get notified, You > Alerts). Skip closes it at any step.
//  - Loaded before the app's main script, so "brand new" is read before the app saves its first settings, and the app
//    waits for step 2 to ask for location (window.tfWelcome.pending) instead of asking the moment it opens.
//  - tf:welcomed = true once it's closed; devices that used the app before never see it.
//  - Location: "Allow location" taps the map's Me button (centres the map on you and finds what's around); "Not now"
//    keeps the app from asking on later opens (tf:track = false) until Me is tapped.
(() => {
  "use strict";
  const KEY = "tf:welcomed";
  const has = (k) => { try { return localStorage.getItem(k) != null; } catch { return true; } };
  const usedBefore = (() => {
    try {
      const v = JSON.parse(localStorage.getItem("tf:notifyVisit"));
      if (v) return true;
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith("tf:")) return true; }
    } catch { return true; }   // no storage: it couldn't remember being closed, so don't show it at all
    return false;
  })();
  // A friend's cabin trip link (#trip=, alex 2026-11-16 "when you receive the invite from a friend, what do you see"):
  // the trip opens straight away, without the welcome on top (picking another sport there closed the trip).
  const pending = !has(KEY) && !usedBefore && !/[?&]nowelcome\b/.test(location.search) && !/^#trip=/.test(location.hash);
  const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  // The sport a brand-new device opens in follows the season (alex 2026-11-27): Skiing from Nov 15 to Apr 30, MTB the
  // rest of the year, on the phone's own calendar. Only when the welcome shows (a device that never used the app):
  // anyone who used it before keeps their last sport (tf:sport). It's the default only; nothing is saved here, so
  // What's new and the other "used before" checks still see a new device. Readers use window.tfFirstSport || "mtb"
  // (winter.js, index.html, map3d.js). A shared link (#route=, #trail=, #pin=, #live=) opens its own sport instead, so
  // it gets no season default, and a sport link (#sport=, index.html) opens its own sport. window.tfSeasonDate (a date string) pins the day for the phone test.
  const seasonSport = (d) => { const md = (d.getMonth() + 1) * 100 + d.getDate(); return md >= 1115 || md <= 430 ? "ski" : "mtb"; };
  if (pending && !window.tfSportLink && !/^#\w+=/.test(location.hash)) { const d = window.tfSeasonDate ? new Date(window.tfSeasonDate + "T12:00") : new Date(); window.tfFirstSport = isNaN(d) ? "mtb" : seasonSport(d); }

  const SPORTS = [
    ["mtb", "🚵", "Mountain biking", "Trails new to you, and where the dirt is likely best today"],
    ["ski", "⛷", "Skiing", "Ski tours, avalanche forecast, huts and resorts"],
    ["hunt", "🦌", "Hunting", "Zones, open seasons, no-shooting areas and wind"],
    ["fish", "🎣", "Fishing", "Stocked lakes, fishing rules and river flow"],
    ["moto", "🏍", "Adventure moto (ADV)", "Gravel and back roads graded for your bike"],
    ["hike", "🥾", "Hiking", "Hikes by grade, likely snow on the trail, park passes"],
  ];
  // Step 2: why location helps, in each sport's own words.
  const HERE = {
    mtb: "The map opens where you are, with the trails around you and today's ground estimate.",
    ski: "The map opens on the mountains around you, with today's avalanche danger for that area.",
    hunt: "The map opens where you are, with the hunting zone you're in and its open seasons.",
    fish: "The map opens where you are, with the lakes and rivers nearby and when they were last stocked.",
    hike: "The map opens where you are, with the hiking trails around you coloured by grade.",
    moto: "The map opens where you are, with the roads around you coloured for your bike.",
  };

  window.tfWelcome = { pending, open: () => open(true) };
  if (!pending) return;

  const css = document.createElement("style");
  css.textContent = `
dialog.welc { border: 0; border-radius: 20px; background: var(--panel); color: var(--fg); padding: 18px 18px 14px; width: min(420px, calc(100vw - 24px)); box-sizing: border-box; box-shadow: 0 14px 50px rgba(0,0,0,.4); font: inherit; overflow: auto; }
dialog.welc::backdrop { background: rgba(6,16,10,.55); }
dialog.welc .welc-top { display: flex; align-items: center; gap: 6px; margin-bottom: 10px; }
dialog.welc .welc-dots { display: flex; gap: 6px; flex: 1; }
dialog.welc .welc-dots i { width: 22px; height: 5px; border-radius: 3px; background: var(--line); }
dialog.welc .welc-dots i.on { background: var(--accent); }
dialog.welc .welc-skip { font: inherit; font-size: .9rem; background: none; border: 0; color: var(--muted); padding: 6px 4px; cursor: pointer; }
dialog.welc h2 { margin: 0 0 4px; font-family: var(--font-display); font-size: 1.45rem; line-height: 1.15; }
dialog.welc .welc-lead { margin: 0 0 12px; color: var(--muted); font-size: .95rem; line-height: 1.35; }
dialog.welc .welc-sports { display: flex; flex-direction: column; gap: 8px; }
dialog.welc .welc-sports button { display: grid; grid-template-columns: 40px 1fr; align-items: center; column-gap: 10px; text-align: left; font: inherit; color: var(--fg); background: var(--chip); border: 1px solid var(--line); border-radius: 14px; padding: 10px 12px; cursor: pointer; min-height: 58px; }
dialog.welc .welc-sports button:active { transform: scale(.98); }
dialog.welc .welc-sports .i { grid-row: span 2; font-size: 1.7rem; text-align: center; display: flex; justify-content: center; }
dialog.welc .welc-sports b { font-size: 1.02rem; }
dialog.welc .welc-sports button { grid-template-columns: 40px 1fr auto; min-height: 52px; }
dialog.welc .welc-sports .i { grid-row: auto; }
dialog.welc .welc-sports button[aria-pressed="true"] { border: 2px solid var(--accent); padding: 9px 11px; }
dialog.welc .welc-mark { font-size: .75rem; font-weight: 800; background: var(--accent); color: var(--accent-fg, #fff); border-radius: 8px; padding: 4px 8px; display: inline-flex; align-items: center; }
dialog.welc .welc-mark.tick { padding: 4px 5px; }
dialog.welc .welc-opens { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 12px 0 0; }
dialog.welc .welc-opens span { color: var(--muted); font-size: .85rem; margin-right: 2px; }
dialog.welc .welc-opens button { font: inherit; font-size: .88rem; font-weight: 700; color: var(--fg); background: var(--chip); border: 1px solid var(--line); border-radius: 999px; padding: 0 14px; min-height: 44px; cursor: pointer; }
dialog.welc .welc-opens button[aria-pressed="true"] { background: var(--accent); border-color: var(--accent); color: var(--accent-fg, #fff); }
dialog.welc .welc-go:disabled { opacity: .45; cursor: default; }
dialog.welc .welc-sports small { color: var(--muted); font-size: .82rem; line-height: 1.25; }
dialog.welc .welc-pin { text-align: center; margin: 0 0 6px; line-height: 0; }
dialog.welc:focus { outline: none; }
dialog.welc .welc-note { color: var(--muted); font-size: .82rem; margin: 10px 0 0; text-align: center; }
dialog.welc .welc-go { display: block; width: 100%; margin-top: 16px; font: inherit; font-weight: 800; font-size: 1.02rem; padding: 13px; border-radius: 14px; border: 0; background: var(--cta); color: var(--cta-fg); cursor: pointer; }
dialog.welc .welc-later { display: block; width: 100%; margin-top: 6px; font: inherit; padding: 10px; background: none; border: 0; color: var(--muted); cursor: pointer; }`;
  document.head.append(css);

  let dlg = null, sport = window.tfFirstSport || "mtb", step = 0, forced = false;
  const picks = [];   // step 0: the sports picked, main first
  const tick = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
  const lead = window.tfFirstSport;   // the season's sport is listed first on a new device; reopened, the usual order
  const canLocate = () => !!navigator.geolocation && !!document.getElementById("locate");
  const steps = () => (canLocate() ? 2 : 1);
  function close() {
    set(KEY, true);
    // A new device: the first answer card (first-win.js) shows on its first 3 opens, then the one-time tips (tips.js).
    // Devices that used the app before never get them.
    try {
      if (!forced && localStorage.getItem("tf:fw") == null) set("tf:fw", { n: 0 });   // not the welcome opened again
      if (!forced && localStorage.getItem("tf:tips") == null) set("tf:tips", { seen: [] });
      if (!forced && localStorage.getItem("tf:lmFold") == null) set("tf:lmFold", {});   // Layers: Weather and Show on the map folded (tips.js)
    } catch {}
    window.tfWelcome.pending = false;
    picked();   // Skip: the sport already showing
    if (dlg && dlg.open) dlg.close();
    if (window.tfLocateAfterWelcome) window.tfLocateAfterWelcome();   // Skip: still open on the rider, not all of BC
    document.dispatchEvent(new CustomEvent("tf:welcomed"));   // map3d.js: Skiing's 3D opens now, not behind the welcome
  }
  // Line drawings, never emoji, in the interface (line-icons.js loads before this file; alex 2026-12-09 plan check).
  const ln = (e, n) => (window.tfLine ? window.tfLine(e, n) : "");
  function render() {
    const n = steps(), at = step;
    const top = `<div class="welc-top"><div class="welc-dots" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i class="${i <= at ? "on" : ""}"></i>`).join("")}</div><button type="button" class="welc-skip" data-skip>Skip</button></div>`;
    if (step === 0) {
      // "What do you do?" (alex 2026-12-12, simpler first minutes): pick every sport you do; the first one picked is the
      // main one, which the app opens on. The picks go first in the Sport menu and the sport row (tf:sportRecent).
      // A tap only turns a sport on or off (a tick); with two or more, an "Opens on" row picks the main one, said only there (alex 2026-12-26: the
      // first two weeks' new phones tapped the list 5 to 15 times when a second tap made a sport main and a third took it away).
      dlg.innerHTML = `${top}<h2>What do you do?</h2><p class="welc-lead">Pick every sport you do. The app opens on your main one, near you. Change it any time with the sport button on the map.</p>
        <div class="welc-sports" role="group" aria-label="Sports">${[...SPORTS].sort((a, b) => (b[0] === lead) - (a[0] === lead)).map(([id, icon, name]) => { const at = picks.indexOf(id); return `<button type="button" data-sport="${id}" aria-pressed="${at >= 0}" class="${at === 0 ? "main" : ""}"><span class="i" aria-hidden="true">${ln(icon, 28)}</span><b>${name}</b>${at >= 0 ? `<span class="welc-mark tick" aria-hidden="true">${tick}</span>` : ""}</button>`; }).join("")}</div>
        ${picks.length > 1 ? `<div class="welc-opens" role="group" aria-label="Opens on"><span>Opens on</span>${picks.map((id) => `<button type="button" data-main="${id}" aria-pressed="${id === picks[0]}">${(SPORTS.find((p) => p[0] === id) || [, , id])[2]}</button>`).join("")}</div>` : `<p class="welc-note">Pick one or more.</p>`}
        <button type="button" class="welc-go" data-cont ${picks.length ? "" : "disabled"}>Continue</button>`;
    } else {
      dlg.innerHTML = `${top}<div class="welc-pin" aria-hidden="true"><svg viewBox="0 0 24 24" width="52" height="52"><path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7z" fill="#e03131"/><circle cx="12" cy="9" r="2.6" fill="#fff"/></svg></div><h2>See what's around you</h2><p class="welc-lead">${HERE[sport]}</p>
        <button type="button" class="welc-go" data-loc>Allow location</button><button type="button" class="welc-later" data-next>Not now</button>
        <p class="welc-note">Only used to show you on the map and find what's close. Turn it off any time in your phone's settings.</p>`;
    }
    dlg.scrollTop = 0;
    if (dlg.open) dlg.focus({ preventScroll: true });
  }
  function pickSport(s) {
    sport = s;
    const sel = document.getElementById("sport");
    if (sel && sel.value !== s) { sel.value = s; sel.dispatchEvent(new Event("change", { bubbles: true })); }
    picked();
  }
  // index.html waits for this before fetching MTB's trail files on a first open (none for Skiing).
  const picked = () => { if (window.tfWelcome.picked) return; window.tfWelcome.picked = true; document.dispatchEvent(new CustomEvent("tf:welcomepick")); };
  function open(force) {
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.className = "welc";
      dlg.setAttribute("aria-label", "Welcome to Trail Finder");
      dlg.tabIndex = -1;
      dlg.addEventListener("cancel", close);   // Escape or the back gesture closes it like Skip
      dlg.addEventListener("click", (e) => {
        const b = e.target.closest("button");
        if (!b) return;
        if (b.dataset.skip != null) { close(); return; }
        if (b.dataset.sport) {
          // On or off: not picked, it is added (the first is the main one); picked, it is taken away (the next one is main).
          const id = b.dataset.sport, at = picks.indexOf(id);
          if (at < 0) picks.push(id); else picks.splice(at, 1);
          render(); dlg.querySelector(`[data-sport="${id}"]`)?.focus({ preventScroll: true });
          return;
        }
        if (b.dataset.main) {
          const id = b.dataset.main, at = picks.indexOf(id);
          if (at > 0) picks.splice(0, 0, ...picks.splice(at, 1));
          render(); dlg.querySelector(`[data-main="${id}"]`)?.focus({ preventScroll: true });
          return;
        }
        if (b.dataset.cont != null && picks.length) {
          // Every pick, main first, before the switch (winter.js adds the main one on top and redraws the Sport menu), kept
          // with the account too.
          set("tf:sportRecent", picks.slice()); window.dispatchEvent(new Event("tf:setting"));
          pickSport(picks[0]);
          if (canLocate()) { step = 1; render(); } else close();
          return;
        }
        // Location is the last screen: the map, near the rider, with the first answer card (first-win.js).
        if (b.dataset.loc != null) { set("tf:track", true); document.getElementById("locate").click(); close(); return; }
        if (b.dataset.next != null) { set("tf:track", false); close(); }
      });
      document.body.append(dlg);
    }
    forced = !!force;
    if (force) {
      const sel = document.getElementById("sport"); sport = (sel && sel.value) || "mtb";
      // Opened again (How it works): the sports picked before, the one open now as the main one.
      let r = []; try { r = JSON.parse(localStorage.getItem("tf:sportRecent")) || []; } catch {}
      picks.length = 0; picks.push(...[sport, ...(Array.isArray(r) ? r : [])].filter((x, i, l) => SPORTS.some((p) => p[0] === x) && l.indexOf(x) === i));
    }
    step = 0; render();
    if (!dlg.open) dlg.showModal();
    dlg.focus({ preventScroll: true });   // not on Skip, which would show its focus ring
  }
  // As soon as the page is ready (another popup open first: wait for it).
  const start = (tries = 20) => {
    if (!window.tfWelcome.pending) return;
    // The terms come first (risk.js "Before you head out"): wait for I agree however long it's read.
    if (window.tfTerms && window.tfTerms.pending) { document.addEventListener("tf:terms", () => setTimeout(start, 300), { once: true }); return; }
    if (document.querySelector("dialog[open]") && tries > 0) { setTimeout(() => start(tries - 1), 500); return; }
    open();
  };
  // Once the app's scripts have run (DOMContentLoaded), not after every map picture has arrived ("load"): with the terms
  // now showing at once, I agree came before "load" and the screen sat on a map that did nothing (2026-11-06).
  if (document.readyState !== "loading") setTimeout(start, 300); else document.addEventListener("DOMContentLoaded", () => setTimeout(start, 300), { once: true });
})();

// Ask before anything goes to Google's AI (go-public checklist items 1 and 2, alex 2026-11-02). Apple's rule 5.1.2(i)
// wants a clear yes before personal data goes to a third-party AI, and Google's Gemini terms are for people 18 or older.
// Photo find (Gemini + Google image search), Ask in plain words and fish ID call window.tfAiConsent.ask(kind) before
// their first call to the AI; the answer is kept on this device (tf:aiOk = { ok, adult, at }). No, or under 18: the AI
// is skipped and the rest of each tool still works on the phone. More → Google's AI turns it on or off later.
(() => {
  "use strict";
  const KEY = "tf:aiOk";
  const get = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
  const put = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} };
  // The accuracy test (scripts/photo-find-test.mjs) runs photo find on its own: it never waits for a tap.
  const test = () => !!window.tfPhotoTest;
  const WHAT = {
    photo: ["A small copy of your picture, and any words you typed with it, goes to Google's Gemini AI and Google image search to find where it was taken.",
      "Without it, photo find still uses the spot saved in the photo and the words it can read on your phone."],
    ask: ["Your question goes to Google's Gemini AI so it can understand it.",
      "Without it, your question is read on your phone, which understands fewer ways of asking."],
    fish: ["A small copy of your catch photo goes to Google's Gemini AI to name the fish.",
      "Without it, pick the fish from the list yourself."],
    settings: ["Photo find, Ask in plain words and fish ID can send your pictures and questions to Google's Gemini AI.",
      "Without it, they still work on your phone, with fewer answers."],
  };
  let dlg = null, waiting = [];
  function done(ok, adult) {
    put({ ok, adult: !!adult, at: new Date().toISOString() });
    if (dlg && dlg.open) dlg.close();
    const w = waiting; waiting = [];
    w.forEach((f) => f(ok));
    document.dispatchEvent(new CustomEvent("tf:aiconsent", { detail: { ok } }));
  }
  function show(kind) {
    const [what, without] = WHAT[kind] || WHAT.settings;
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.className = "ai-ok";
      dlg.setAttribute("aria-label", "Use Google's AI?");
      dlg.tabIndex = -1;
      dlg.addEventListener("cancel", (e) => { e.preventDefault(); done(false, false); });   // Escape or back = No
      dlg.addEventListener("change", (e) => { if (e.target.matches("[data-adult]")) dlg.querySelector("[data-yes]").disabled = !e.target.checked; });
      dlg.addEventListener("click", (e) => {
        const b = e.target.closest("button");
        if (!b) return;
        if (b.dataset.yes != null) { if (dlg.querySelector("[data-adult]").checked) done(true, true); }
        else if (b.dataset.no != null) done(false, false);
      });
      document.body.append(dlg);
    }
    dlg.innerHTML = `<h2>Use Google's AI?</h2>
      <p class="ai-ok-lead">${what}</p>
      <ul class="ai-ok-list">
        <li>Your name and email aren't sent.</li>
        <li>Google may keep it and use it to improve its products.</li>
        <li>Google only allows its AI for people 18 or older.</li>
      </ul>
      <label class="ai-ok-adult"><input type="checkbox" data-adult> <span>I'm 18 or older</span></label>
      <button type="button" class="ai-ok-go" data-yes disabled>Yes, use Google's AI</button>
      <button type="button" class="ai-ok-no" data-no>No thanks</button>
      <p class="ai-ok-note"><span>${without}</span> <span>Change it any time in You, Google's AI (☰ Menu on a computer).</span> <a href="privacy.html" target="_blank" rel="noopener">Privacy</a></p>`;
    if (!dlg.open) dlg.showModal();
    dlg.focus({ preventScroll: true });
  }
  const css = document.createElement("style");
  css.textContent = `
dialog.ai-ok { border: 0; border-radius: 20px; background: var(--panel); color: var(--fg); padding: 18px 18px 14px; width: min(420px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); box-sizing: border-box; box-shadow: 0 14px 50px rgba(0,0,0,.4); font: inherit; overflow: auto; }
dialog.ai-ok::backdrop { background: rgba(6,16,10,.55); }
dialog.ai-ok:focus { outline: none; }
dialog.ai-ok h2 { margin: 0 0 6px; font-family: var(--font-display); font-size: 1.45rem; line-height: 1.15; }
dialog.ai-ok .ai-ok-lead { margin: 0 0 10px; font-size: .95rem; line-height: 1.4; }
dialog.ai-ok .ai-ok-list { margin: 0 0 12px; padding-left: 20px; font-size: .9rem; line-height: 1.4; color: var(--muted); display: flex; flex-direction: column; gap: 3px; }
dialog.ai-ok .ai-ok-adult { display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 6px 12px; border: 1px solid var(--line); border-radius: 12px; background: var(--chip); font-weight: 700; cursor: pointer; }
dialog.ai-ok .ai-ok-adult input { width: 22px; height: 22px; margin: 0; accent-color: var(--accent); flex: none; }
dialog.ai-ok .ai-ok-go { display: block; width: 100%; margin-top: 14px; font: inherit; font-weight: 800; font-size: 1.02rem; padding: 13px; border-radius: 14px; border: 0; background: var(--cta); color: var(--cta-fg); cursor: pointer; }
dialog.ai-ok .ai-ok-go:disabled { opacity: .4; cursor: default; }
dialog.ai-ok .ai-ok-no { display: block; width: 100%; min-height: 44px; margin-top: 4px; font: inherit; padding: 10px; background: none; border: 0; color: var(--muted); cursor: pointer; }
dialog.ai-ok .ai-ok-note { color: var(--muted); font-size: .82rem; line-height: 1.35; margin: 6px 0 0; text-align: center; }
dialog.ai-ok .ai-ok-note a { color: inherit; }`;
  document.head.append(css);
  window.tfAiConsent = {
    // true or false once answered on this device, null before.
    state() { if (test()) return true; const v = get(); return v && typeof v.ok === "boolean" ? v.ok : null; },
    ok() { return this.state() === true; },
    // The answer, asking first if there isn't one yet. Resolves true or false.
    ask(kind) {
      const s = this.state();
      if (s !== null) return Promise.resolve(s);
      return new Promise((res) => { waiting.push(res); show(kind); });
    },
    // More → Google's AI: On asks again (the 18 or older box), Off turns it off at once.
    set(on) { if (on) { waiting.push(() => {}); show("settings"); } else done(false, false); },
  };
})();
