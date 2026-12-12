// First-open welcome (alex, 2026-10-27: testers stay a minute or two and never search or save). A brand-new device gets
// three short screens before anything else: pick your sport, allow location, and what the map's words mean for that
// sport (each sport its own wording, nothing about bikes outside MTB and Adventure moto). Skip closes it at any step.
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
  // it gets no season default. window.tfSeasonDate (a date string) pins the day for the phone test.
  const seasonSport = (d) => { const md = (d.getMonth() + 1) * 100 + d.getDate(); return md >= 1115 || md <= 430 ? "ski" : "mtb"; };
  if (pending && !/^#\w+=/.test(location.hash)) { const d = window.tfSeasonDate ? new Date(window.tfSeasonDate + "T12:00") : new Date(); window.tfFirstSport = isNaN(d) ? "mtb" : seasonSport(d); }

  const SPORTS = [
    ["mtb", "🚵", "Mountain biking", "Trails new to you, and where the dirt is likely best today"],
    ["ski", "⛷", "Skiing", "Ski tours, avalanche forecast, huts and resorts"],
    ["hunt", "🦌", "Hunting", "Zones, open seasons, no-shooting areas and wind"],
    ["fish", "🎣", "Fishing", "Stocked lakes, fishing rules and river flow"],
    ["moto", "🏍", "Adventure moto (ADV)", "Gravel and back roads graded for your bike"],
    ["hike", "🥾", "Hiking", "Hikes by grade, likely snow on the trail, park passes"],
  ];
  // Step 2 (why location helps) and step 3 (what you'll see), in each sport's own words.
  const WORDS = {
    mtb: {
      here: "The map opens where you are and lists the trails around you, starting with the ones you probably haven't ridden yet.",
      lines: [
        ["New", "new", "Trails added to the map in the last 6 months: the ones you likely don't know yet. Pick how new in Find."],
        ["Loam", "loam", "An estimate of how damp the dirt is, from Open-Meteo soil moisture. <b>Prime loam</b> (teal dots) is likely the best riding, <b>Tacky</b> is good, low moisture or wet less so."],
        ["Tap", "tap", "Tap any trail for its level, weather and loam. Colours: green, blue, black, red."],
      ],
      go: "Find new trails",
    },
    ski: {
      here: "The map opens on the mountains around you, with today's avalanche danger for that area.",
      lines: [
        ["Danger", "avy", "Today's avalanche forecast from Avalanche Canada, from Low (green) to Extreme (black). Always read the full forecast."],
        ["Tours", "tour", "Ski tours, huts and trailhead parking. Tap a tour for its climb, steep parts and today's light: Normal, Extra caution or Not recommended."],
        ["Tap", "tap", "Tap anywhere on the mountain for its slope, aspect, height and snow."],
      ],
      go: "Start skiing",
    },
    hunt: {
      here: "The map opens where you are, with the hunting zone you're in and its open seasons.",
      lines: [
        ["Zones", "zone", "Hunting zones with their numbers. Tap the map for that zone's open seasons (● Open today) and rules, from the province's regulations."],
        ["Red", "red", "Red marks no-shooting areas on the map: towns, parks and closures. Some may be missing: the regulations decide."],
        ["Wind", "wind", "The orange cone shows where the wind likely takes your scent now (a weather model's estimate)."],
      ],
      go: "Start hunting",
    },
    fish: {
      here: "The map opens where you are, with the lakes and rivers nearby and when they were last stocked.",
      lines: [
        ["Today", "new", "Where to fish today: stocked lakes and rivers near you, best first."],
        ["Tap", "tap", "Tap a lake, river or the sea for its rules, its fish and the last stocking."],
        ["Private", "priv", "Your catches and spots stay yours: there's no public catch map."],
      ],
      go: "Start fishing",
    },
    hike: {
      here: "The map opens where you are, with the hiking trails around you coloured by grade.",
      lines: [
        ["Colours", "road", "The mountain bike colours: <b style=\"color:#2f9e44\">green</b> easy, <b style=\"color:#1c6fe0\">blue</b> moderate, <b>black</b> hard, <b style=\"color:#d6202a\">red</b> expert."],
        ["Tap", "tap", "Tap a hike for its time, the likely snow at the top today, the park pass and closures."],
        ["Snow", "new", "Snow line: a forecast of how low the snow comes in the next 3 days."],
      ],
      go: "Start hiking",
    },
    moto: {
      here: "The map opens where you are, with the roads around you coloured for your bike.",
      lines: [
        ["Bike", "tour", "Set up your bike first (in the panel): every road is graded for it and your fuel range."],
        ["Colours", "road", "<b style=\"color:#2f9e44\">Green</b> likely fine for your bike, <b style=\"color:#f08c00\">orange</b> hard, <b style=\"color:#e03131\">red</b> not for it."],
        ["Tap", "tap", "Tap a road for its surface, closures and what's on the way."],
      ],
      go: "Start riding",
    },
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
dialog.welc h2 .welc-h-i { display: inline-flex; vertical-align: -3px; }
dialog.welc .welc-sports b { font-size: 1.02rem; }
dialog.welc .welc-sports button { grid-template-columns: 40px 1fr auto; min-height: 52px; }
dialog.welc .welc-sports .i { grid-row: auto; }
dialog.welc .welc-sports button[aria-pressed="true"] { border: 2px solid var(--accent); padding: 9px 11px; }
dialog.welc .welc-mark { font-size: .75rem; font-weight: 800; background: var(--accent); color: #fff; border-radius: 8px; padding: 4px 8px; display: inline-flex; align-items: center; }
dialog.welc .welc-mark.tick { padding: 4px 5px; }
dialog.welc .welc-go:disabled { opacity: .45; cursor: default; }
dialog.welc .welc-sports small { color: var(--muted); font-size: .82rem; line-height: 1.25; }
dialog.welc .welc-pin { text-align: center; margin: 0 0 6px; line-height: 0; }
dialog.welc:focus { outline: none; }
dialog.welc .welc-note { color: var(--muted); font-size: .82rem; margin: 10px 0 0; text-align: center; }
dialog.welc .welc-lines { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
dialog.welc .welc-lines li { display: grid; grid-template-columns: 64px 1fr; gap: 10px; align-items: start; font-size: .93rem; line-height: 1.35; }
dialog.welc .welc-tag { display: inline-block; text-align: center; font-size: .72rem; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; border-radius: 8px; padding: 5px 2px; background: var(--chip); color: var(--fg); border: 1px solid var(--line); }
dialog.welc .welc-tag.new { background: #1f7a4d; color: #fff; border-color: #1f7a4d; }
dialog.welc .welc-tag.loam { background: #14b8a6; color: #04201c; border-color: #14b8a6; }
dialog.welc .welc-tag.avy { background: linear-gradient(90deg, #52b947 0 33%, #fff200 33% 66%, #f7941e 66%); color: #111; border-color: transparent; }
dialog.welc .welc-tag.red { background: #e03131; color: #fff; border-color: #e03131; }
dialog.welc .welc-tag.wind { background: #f08c00; color: #111; border-color: #f08c00; }
dialog.welc .welc-tag.zone { background: #222; color: #fff; border-color: #fff; box-shadow: 0 0 0 1px #222; }
dialog.welc .welc-tag.tour { background: #2b7de9; color: #fff; border-color: #2b7de9; }
dialog.welc .welc-tag.road { background: linear-gradient(90deg, #2f9e44 0 33%, #f08c00 33% 66%, #e03131 66%); color: #fff; border-color: transparent; }
dialog.welc .welc-tag.priv { background: #555; color: #fff; border-color: #555; }
dialog.welc .welc-go { display: block; width: 100%; margin-top: 16px; font: inherit; font-weight: 800; font-size: 1.02rem; padding: 13px; border-radius: 14px; border: 0; background: var(--cta); color: var(--cta-fg); cursor: pointer; }
dialog.welc .welc-later { display: block; width: 100%; margin-top: 6px; font: inherit; padding: 10px; background: none; border: 0; color: var(--muted); cursor: pointer; }`;
  document.head.append(css);

  let dlg = null, sport = window.tfFirstSport || "mtb", step = 0, forced = false;
  const picks = [];   // step 0: the sports picked, main first
  const tick = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
  const lead = window.tfFirstSport;   // the season's sport is listed first on a new device; reopened, the usual order
  const canLocate = () => !!navigator.geolocation && !!document.getElementById("locate");
  // Last step, only for a sport with phone notifications on a device that can get them (notify.js, guarded: a stale
  // cached notify.js just skips it). alex 2026-11-21: "Offer it in the first welcome".
  // Fishing watches lakes near the rider, so only after Allow location (step 2).
  let located = false, pushDone = false;
  const offer = () => !!(window.tfPushAsk && window.tfPushAsk.can && window.tfPushAsk.can(sport)) && (sport !== "fish" || located);
  // Where the rider is, for Fishing's stocking alerts: asked after the Allow box, location already allowed at step 2.
  const spot = () => new Promise((ok, no) => navigator.geolocation.getCurrentPosition(
    (p) => ok([Math.round(p.coords.latitude * 100) / 100, Math.round(p.coords.longitude * 100) / 100]), no, { maximumAge: 600000, timeout: 10000 }));
  const steps = () => (canLocate() ? 3 : 2) + (offer() ? 1 : 0);
  function close() {
    if (step === 3 && !pushDone && window.tfPushAsk && window.tfPushAsk.later) window.tfPushAsk.later();   // Skip or Not now on the notifications step
    set(KEY, true); set("tf:tipSeen", true);   // the small "New here?" tip says the same as step 3
    // A new device: the first answer card (first-win.js) shows on its first 3 opens. Devices that used the app before
    // never get it.
    try { if (!forced && localStorage.getItem("tf:fw") == null) set("tf:fw", { n: 0 }); } catch {}   // not the welcome opened again from How it works
    const tip = document.getElementById("firstTip"); if (tip) tip.hidden = true;
    window.tfWelcome.pending = false;
    picked();   // Skip: the sport already showing
    if (dlg && dlg.open) dlg.close();
    if (window.tfLocateAfterWelcome) window.tfLocateAfterWelcome();   // Skip: still open on the rider, not all of BC
    document.dispatchEvent(new CustomEvent("tf:welcomed"));   // map3d.js: Skiing's 3D opens now, not behind the welcome
  }
  // Line drawings, never emoji, in the interface (line-icons.js loads before this file; alex 2026-12-09 plan check).
  const ln = (e, n) => (window.tfLine ? window.tfLine(e, n) : "");
  function render() {
    const n = steps(), at = !canLocate() && step >= 2 ? step - 1 : step;
    const top = `<div class="welc-top"><div class="welc-dots" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i class="${i <= at ? "on" : ""}"></i>`).join("")}</div><button type="button" class="welc-skip" data-skip>Skip</button></div>`;
    const w = WORDS[sport];
    if (step === 0) {
      // "What do you do?" (alex 2026-12-12, simpler first minutes): pick every sport you do; the first one picked is the
      // main one, which the app opens on. The picks go first in the Sport menu and the sport row (tf:sportRecent).
      dlg.innerHTML = `${top}<h2>What do you do?</h2><p class="welc-lead">Pick every sport you do. The app opens on your main one, near you. Change it any time with the sport button on the map.</p>
        <div class="welc-sports" role="group" aria-label="Sports">${[...SPORTS].sort((a, b) => (b[0] === lead) - (a[0] === lead)).map(([id, icon, name]) => { const at = picks.indexOf(id); return `<button type="button" data-sport="${id}" aria-pressed="${at >= 0}" class="${at === 0 ? "main" : ""}"><span class="i" aria-hidden="true">${ln(icon, 28)}</span><b>${name}</b>${at === 0 ? `<span class="welc-mark">Main</span>` : at > 0 ? `<span class="welc-mark tick" aria-hidden="true">${tick}</span>` : ""}</button>`; }).join("")}</div>
        <p class="welc-note">${picks.length > 1 ? "Tap a picked sport again to make it your main one." : "Pick one or more."}</p>
        <button type="button" class="welc-go" data-cont ${picks.length ? "" : "disabled"}>Continue</button>`;
    } else if (step === 1) {
      dlg.innerHTML = `${top}<div class="welc-pin" aria-hidden="true"><svg viewBox="0 0 24 24" width="52" height="52"><path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7z" fill="#e03131"/><circle cx="12" cy="9" r="2.6" fill="#fff"/></svg></div><h2>See what's around you</h2><p class="welc-lead">${w.here}</p>
        <button type="button" class="welc-go" data-loc>Allow location</button><button type="button" class="welc-later" data-next>Not now</button>
        <p class="welc-note">Only used to show you on the map and find what's close. Turn it off any time in your phone's settings.</p>`;
    } else if (step === 2) {
      const icon = SPORTS.find((s) => s[0] === sport)[1];
      dlg.innerHTML = `${top}<h2><span class="welc-h-i" aria-hidden="true">${ln(icon, 26)}</span> What you'll see</h2><p class="welc-lead">Three things to know, then you're set.</p>
        <ul class="welc-lines">${w.lines.map(([tag, cls, text]) => `<li><span class="welc-tag ${cls}">${tag}</span><span>${text}</span></li>`).join("")}</ul>
        <button type="button" class="welc-go" ${offer() ? "data-next2" : "data-done"}>${offer() ? "Next" : w.go}</button>`;
    } else {
      const bell = window.tfLine ? window.tfLine("🔔", 44) : "";
      dlg.innerHTML = `${top}<div class="welc-pin" aria-hidden="true">${bell && bell !== "🔔" ? bell : ""}</div><h2>Hear when it matters</h2><p class="welc-lead"></p>
        <button type="button" class="welc-go" data-push>Turn on notifications</button><button type="button" class="welc-later" data-done>Not now</button>
        <p class="welc-note">Checked a few times a day. Notifications can be late or missed, so check the source before you go. ${matchMedia("(max-width: 760px)").matches ? "Change it any time in You, Alerts." : "Change it any time with the bell."}</p>`;
      dlg.querySelector(".welc-lead").textContent = window.tfPushAsk.why(sport);
    }
    dlg.scrollTop = 0;
    if (dlg.open) dlg.focus({ preventScroll: true });
  }
  // Turn on from the tap (iPhone asks right then), then say what it watches; with no regions yet, offer to pick them.
  async function pushOn(b) {
    dlg.querySelectorAll("button").forEach((x) => { x.disabled = true; });
    const r = await window.tfPushAsk.turnOn(sport, sport === "fish" ? spot : undefined);
    pushDone = r.ok;
    const w = WORDS[sport];
    dlg.querySelector("h2").textContent = r.ok ? "Notifications are on" : "Notifications aren't on";
    dlg.querySelector(".welc-lead").textContent = !r.ok ? r.text : r.none ? (sport === "fish" ? "Your location didn't come through. Open Alerts with the map on your area to pick where they watch." : "Pick the regions they watch, so they know where to look.") : r.text;
    const note = dlg.querySelector(".welc-note"); if (note) note.remove();
    b.remove();
    const later = dlg.querySelector(".welc-later");
    if (r.ok && r.none) {
      later.insertAdjacentHTML("beforebegin", `<button type="button" class="welc-go" data-pick>${sport === "fish" ? "Open Alerts" : "Pick regions"}</button>`);
      later.textContent = "Later";
    } else { later.className = "welc-go"; later.textContent = w.go; }
    dlg.querySelectorAll("button").forEach((x) => { x.disabled = false; });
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
        if (b.dataset.next2 != null) { step = 3; render(); return; }
        if (b.dataset.push != null) { pushOn(b); return; }
        if (b.dataset.pick != null) { close(); setTimeout(() => window.tfPushAsk && window.tfPushAsk.pickRegions && window.tfPushAsk.pickRegions(), 400); return; }
        if (b.dataset.done != null) {
          close();
          // MTB's button says "Find new trails": show them (the New trails chip runs the search and shows the list).
          if (sport === "mtb") setTimeout(() => document.querySelector('#peekQuick [data-q="new"]')?.click(), 400);
          return;
        }
        if (b.dataset.sport) {
          // Not picked: add it (the first is the main one). Picked, not main: it becomes the main one. Main: unpicked.
          const id = b.dataset.sport, at = picks.indexOf(id);
          if (at < 0) picks.push(id); else if (at > 0) picks.splice(0, 0, ...picks.splice(at, 1)); else picks.shift();
          render(); dlg.querySelector(`[data-sport="${id}"]`)?.focus({ preventScroll: true });
          return;
        }
        if (b.dataset.cont != null && picks.length) {
          // Every pick, main first, before the switch (winter.js adds the main one on top and redraws the Sport menu), kept
          // with the account too.
          set("tf:sportRecent", picks.slice()); window.dispatchEvent(new Event("tf:setting"));
          pickSport(picks[0]);
          step = canLocate() ? 1 : 2; render(); return;
        }
        if (b.dataset.loc != null) { located = true; set("tf:track", true); document.getElementById("locate").click(); step = 2; render(); return; }
        if (b.dataset.next != null) { set("tf:track", false); step = 2; render(); }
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
