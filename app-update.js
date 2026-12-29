// New app build card (alex, 2026-10-27: "add a popup every time there is a newer build available for them and tell
// them to update it in TestFlight"; 2026-12-13: "The app should notify the user when they are not using the latest
// build. The app should check that every time you open the app"). Inside the iPhone and Android apps only; on the
// website this file does nothing.
//  - iPhone: data/app-build.json, written by scripts/app-build.mjs (app-build.yml) from App Store Connect right after
//    each build reaches TestFlight ("TestFlight Friends" finishing) and on a timer: { build } = newest build the Friends
//    group can install, { newest } = newest for internal testers (alex), who get each build before Friends. It sat on
//    322 while 332 was in TestFlight (2026-12-13): the timer is "hourly" but GitHub ran it about twice a day.
//  - Android: data/android-build.json { build }, written by android-app.yml as soon as a build is sent to the Google
//    Play closed test. Google checks each build before testers get it (no API says when), so the card says so.
//  - A phone that ever ran a build newer than Friends' is an internal tester's (tf:appInternal): it's told about
//    { newest }, everyone else about { build }. So is alex's when signed in (tf_is_admin, supabase/usage.sql).
//  - The installed build comes from the App plugin (CFBundleVersion / versionCode = the build workflow's run number).
//    iPhone builds up to 24 don't have that plugin: with the Device plugin it's 17-24 (counted as 24), without it 16.
//  - Checked on every open and every time the app comes back to the screen (a tiny file, after the map is up, never
//    in the way of a tap). The card shows on every open while the phone is behind; "Later" quiets it until the app is
//    opened again, or for LATER_MS while it stays open in the background (a newer build than that card's shows anyway). It waits for any other popup or a ride to
//    be off the screen, however long that takes (it used to give up after 40 s, behind the first-open screens).
(() => {
  "use strict";
  const C = window.Capacitor;
  if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;
  const OS = C.getPlatform ? C.getPlatform() : "ios";
  if (OS !== "ios" && OS !== "android") return;
  const INTERNAL = "tf:appInternal", WAIT_MS = 1200, AGAIN_MS = 30e3, BUSY_MS = 3000, LATER_MS = 8 * 3600e3;
  const has = (name) => (C.isPluginAvailable ? C.isPluginAvailable(name) : !!(C.Plugins || {})[name]);
  const plugin = (name) => (C.registerPlugin ? C.registerPlugin(name) : (C.Plugins || {})[name]);
  const num = (v) => parseInt(v, 10) || 0;

  const installed = () => has("App")
    ? Promise.resolve(plugin("App").getInfo()).then((i) => num(i && i.build)).catch(() => 0)
    : Promise.resolve(OS === "ios" ? (has("Device") ? 24 : 16) : 0);
  const latest = () => fetch(OS === "ios" ? "data/app-build.json" : "data/android-build.json", { cache: "no-store" }).then((r) => r.json())
    .then((d) => ({ build: num(d && d.build), newest: Math.max(num(d && d.build), num(d && d.newest)) })).catch(() => ({ build: 0, newest: 0 }));
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch {} return null; };
  const admin = () => {
    const a = window.tfAccount;
    if (OS !== "ios" || store(INTERNAL) || !a || !a.user || !a.client) return Promise.resolve();
    return a.client.rpc("tf_is_admin").then(({ data }) => { if (data === true) store(INTERNAL, "1"); }, () => {});
  };
  // Test runs (phone-test, layer-audit, the Real iPhone run) keep the card away with tf:appUpdateSeen = "99999:...";
  // a real phone's older "build:time" value from the once-a-day card is ignored: every open counts now.
  const testOff = () => num(String(store("tf:appUpdateSeen") || "").split(":")[0]) >= 99999;

  const css = document.createElement("style");
  css.textContent = `
dialog.appupd { border: 1px solid var(--line); border-radius: 16px; background: var(--panel); color: var(--fg); padding: 18px 16px 14px; width: min(380px, calc(100vw - 32px)); box-sizing: border-box; box-shadow: 0 10px 40px rgba(0,0,0,.3); font: inherit; text-align: center; }
dialog.appupd::backdrop { background: rgba(0,0,0,.4); }
dialog.appupd .au-icon { display: inline-flex; color: var(--fg); }
dialog.appupd .au-icon svg { width: 32px; height: 32px; }
dialog.appupd h2 { margin: 8px 0 6px; font-family: var(--font-display); font-size: 1.25rem; }
dialog.appupd p { margin: 0 0 4px; font-size: .95rem; line-height: 1.35; }
dialog.appupd p.au-how { color: var(--muted); font-size: .85rem; }
dialog.appupd button { display: block; width: 100%; font: inherit; font-weight: 700; padding: 12px; border-radius: 12px; cursor: pointer; }
dialog.appupd .au-go { margin-top: 14px; border: 0; background: var(--cta); color: var(--cta-fg); }
dialog.appupd .au-later { margin-top: 8px; border: 1px solid var(--line); background: transparent; color: var(--fg); font-weight: 600; }`;
  document.head.append(css);

  let quietUntil = 0, quietFor = 0, card = null;
  function show(build, have) {
    const ios = OS === "ios";
    const icon = window.tfLineName ? window.tfLineName("download", 32) : "";
    const dlg = document.createElement("dialog");
    dlg.className = "appupd";
    dlg.innerHTML = `${icon ? `<div class="au-icon" aria-hidden="true">${icon}</div>` : ""}<h2>New version of the app</h2>
      <p>${ios ? `Build ${build} is ready for you in TestFlight.` : `Build ${build} was sent to Google Play.`}${have ? ` You have build ${have}.` : ""}</p>
      <p class="au-how">${ios ? "Open TestFlight, then tap Update next to Trail Finder." : "Google checks each new build first, which can take a few hours. Then open Google Play and tap Update."}</p>
      <button type="button" class="au-go">${ios ? "Open TestFlight" : "Open Google Play"}</button><button type="button" class="au-later">Later</button>`;
    dlg.querySelector(".au-go").addEventListener("click", () => {
      dlg.close();
      location.href = ios ? "itms-beta://" : "https://play.google.com/store/apps/details?id=com.allduf.trailfinder";
    });
    dlg.querySelector(".au-later").addEventListener("click", () => dlg.close());
    dlg.addEventListener("close", () => { quietUntil = Date.now() + LATER_MS; quietFor = build; card = null; dlg.remove(); });
    document.body.append(dlg);
    card = dlg;
    dlg.showModal();
    dlg.querySelector(".au-go").blur();
  }

  // A brand-new phone's first visit (alex 2026-12-26, two weeks of first-minute numbers: 4 of 15 new phones left for
  // TestFlight or Google Play from this card before seeing any answer): the card waits until the first answer card
  // (first-win.js) has been closed or tapped, or on screen FIRST_SEEN_MS, and at most FIRST_MAX_MS after the welcome.
  // Later opens show it as before.
  const FIRST_SEEN_MS = 20e3, FIRST_MAX_MS = 120e3;
  let firstHold = !!(window.tfWelcome && window.tfWelcome.pending), welcomedAt = 0, cardSince = 0;
  if (firstHold) {
    document.addEventListener("tf:welcomed", () => { welcomedAt = Date.now(); }, { once: true });
    document.addEventListener("tf:fwdone", () => { firstHold = false; }, { once: true });
  }
  const firstWait = () => {
    if (!firstHold) return false;
    if (!welcomedAt && window.tfWelcome && window.tfWelcome.pending) return true;   // the welcome is still up
    welcomedAt = welcomedAt || Date.now();   // closed without its event (never left waiting for good)
    const c = document.getElementById("fwCard"), now = Date.now();
    if (c && !c.hidden) cardSince = cardSince || now; else if (!(window.tfFirstWin && window.tfFirstWin.on)) cardSince = 0;
    if ((cardSince && now - cardSince >= FIRST_SEEN_MS) || now - welcomedAt >= FIRST_MAX_MS || !(window.tfFirstWin && window.tfFirstWin.on)) firstHold = false;
    return firstHold;
  };
  const busy = () => firstWait() || document.hidden || document.querySelector("dialog[open]") || (document.getElementById("about") && !document.getElementById("about").hidden) || document.querySelector(".riding");
  let lastCheck = 0, waiting = 0, pending = false;
  const quiet = (target) => target <= quietFor && Date.now() < quietUntil;   // Later quiets only the build it was for
  function check() {
    lastCheck = Date.now();
    if (card || testOff()) return;
    Promise.all([installed(), latest(), admin()]).then(([have, { build, newest }]) => {
      if (!have || !build) return;
      if (OS === "ios" && have > build) store(INTERNAL, "1");
      const target = store(INTERNAL) ? newest : build;
      if (have >= target || quiet(target)) return;
      const tryShow = () => {
        waiting = 0;
        if (card || quiet(target) || testOff()) return;
        if (document.hidden) { pending = true; return; }   // put away while waiting: looked at again on return
        if (busy()) { waiting = setTimeout(tryShow, BUSY_MS); return; }
        show(target, have);
      };
      clearTimeout(waiting);
      tryShow();
    });
  }
  const start = () => setTimeout(check, WAIT_MS);
  if (document.readyState === "complete") start(); else addEventListener("load", start, { once: true });
  // The app often stays open in the background for days: look again each time it comes back to the screen.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || (!pending && Date.now() - lastCheck <= AGAIN_MS)) return;
    pending = false;
    setTimeout(check, WAIT_MS);
  });
  window.tfAppUpdate = { check: () => check() };
})();
