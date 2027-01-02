// Optional sign-in for Trail Finder (Supabase). Nobody has to sign in: the whole app works without it.
// Signed-in riders get their settings and rides saved to their account, so they follow them to any device.
// The page loads this file; it adds a "Sign in" button to elements marked data-account-slot.
// Pages listen for "tf:account" (fires with detail = user or null) and use window.tfAccount.
(() => {
  // From the Supabase project (Project Settings → API). The anon key is meant to be public; the
  // database only lets each rider read and write their own rows (see supabase/setup.sql).
  const SUPABASE_URL = "https://fohdmserpbkurcvcrbbb.supabase.co";
  const SUPABASE_ANON_KEY = "sb_publishable_kzmEvM2ENCwNcH7-Nu-pOA_88II-bhX";
  const LIB = "vendor/supabase-js-2.99.3.js";

  // Settings saved to the account: the tf:* localStorage keys the pages remember.
  // Not "map3d": 3D turned on at a computer would open a phone straight into 3D, which can run it out of memory.
  const SETTINGS = ["months", "colorBy", "allTrails", "prime", "zone", "basemap4", "satNames", "nearKm", "track", "nameNear", "mode", "nameZone", "want", "folders", "notify", "notifyRead", "toride", "riddenMap", "loamAlert", "loamNew", "loamRide", "loamArea", "notifyNew", "planGone", "planSaved", "recentTrails", "myFinds", "shareOn", "shareKey", "sharePast", "shareFrom", "sharePlaces", "newsSeen",
    // What each sport saves (alex 2026-10-30: trips, spots and pins on the account in every sport). Pins and tracks have
    // their own tables (ski-points.js, ride.html); these are the lists kept in localStorage. listGone comes first: the
    // lists' merges read it.
    "listGone", "skiTrips", "skiTours", "tripPack", "skiWatch", "avyAlert", "fishAlert", "huntAlarms", "motoRoutes", "motoBikes", "motoBike", "hikeSaved", "hikePlans", "hikeTrips", "hikePack", "fishingTrips", "fishingPack", "huntTrips", "huntPack", "motoTrips", "motoPack", "bikeTrips", "bikePack", "seasonGoals", "riddenFirst", "stravaGone", "shareKeep"];
  const STAMP = "tf:settingsAt";   // when this device last changed a setting (ms)

  const api = window.tfAccount = { enabled: !!(SUPABASE_URL && SUPABASE_ANON_KEY), url: SUPABASE_URL, key: SUPABASE_ANON_KEY, client: null, user: null, ready: null };
  // A list item deleted on this device (tf:listGone, { k: list key, id, at }), so the next sync doesn't bring it back
  // from the account. Pages call it before writing the list without the item (that write fires "tf:setting").
  api.gone = (k, ids) => {
    try {
      const at = Date.now(), l = JSON.parse(localStorage.getItem("tf:listGone") || "[]") || [];
      [].concat(ids).forEach((id) => l.unshift({ k, id: String(id), at }));
      localStorage.setItem("tf:listGone", JSON.stringify(l.slice(0, 300)));
    } catch {}
  };
  if (!api.enabled) { api.ready = Promise.resolve(null); return; }

  const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} };
  // Signed in on this device (alex 2026-11-21: "if im already signed in I should not have to re-sign in"):
  //  - TOKEN: the sign-in the library keeps on the device. It's there before the library loads, and stays with no
  //    signal (the library then can't renew it, so api.user can be empty for a while: that is not signed out).
  //  - DEVICE: set at every sign-in, cleared only by Sign out or Delete my account. If the phone loses the saved
  //    sign-in (the phone clears website data, or the account server ends the session), what only needs "has an account
  //    on this device" (saving maps for no signal) still never asks again.
  const TOKEN = `sb-${new URL(SUPABASE_URL).hostname.split(".")[0]}-auth-token`;
  const DEVICE = "trailfinder-signed-in", LAST_EMAIL = "trailfinder-last-email";
  const hasToken = () => !!lsGet(TOKEN);
  api.signedIn = () => !!(api.user || hasToken() || lsGet(DEVICE));

  // ---------- button and sign-in box ----------
  const css = document.createElement("style");
  css.textContent = `
.acct-btn.acct-btn { display: inline-flex; align-items: center; gap: 5px; border: 1.5px solid var(--accent); border-radius: 999px; padding: 3px 11px; margin-left: 4px; }
.acct-btn .acct-dot { width: 20px; height: 20px; border-radius: 50%; background: var(--accent); color: var(--accent-fg, #fff); font-size: .72rem; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; text-transform: uppercase; }
dialog.acct, dialog.acct * { box-sizing: border-box; }
dialog.acct { overflow-x: hidden; border: 1px solid var(--line); border-radius: 14px; background: var(--panel); color: var(--fg); padding: 18px; width: min(380px, calc(100vw - 32px)); box-shadow: 0 10px 40px rgba(0,0,0,.3); font: inherit; }
dialog.acct::backdrop { background: rgba(0,0,0,.4); }
dialog.acct h2 { margin: 0 0 6px; font-family: var(--font-display); font-size: 1.35rem; text-transform: uppercase; letter-spacing: .02em; }
dialog.acct p { margin: 0 0 12px; color: var(--muted); font-size: .92rem; }
dialog.acct input { width: 100%; font: inherit; padding: 10px 12px; border: 1px solid var(--line); border-radius: 9px; background: var(--bg); color: var(--fg); margin-bottom: 10px; }
dialog.acct .acct-row { display: flex; gap: 8px; justify-content: flex-end; flex-wrap: wrap; }
dialog.acct button { font: inherit; font-weight: 600; padding: 9px 14px; border-radius: 9px; border: 1px solid var(--line); background: var(--chip); color: var(--fg); cursor: pointer; }
dialog.acct button.go { background: var(--accent); color: var(--accent-fg, #fff); border-color: transparent; }
dialog.acct button:disabled { opacity: .6; cursor: default; }
dialog.acct .acct-msg { min-height: 1.2em; font-size: .88rem; margin: 0 0 10px; color: var(--fg); }
dialog.acct .acct-msg.err { color: var(--err, #c0392b); }
dialog.acct .acct-ok { margin: -6px 0 12px; padding: 8px 10px; border-radius: 9px; font-size: .9rem; font-weight: 600; background: #e3f3e6; color: #1e6b34; }
dialog.acct .acct-ok:not(.err)::before { content: "\\2713  "; }
dialog.acct .acct-ok.err { background: #fbe5e2; color: #c0392b; }
dialog.acct .acct-alt { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-top: 12px; font-size: .88rem; }
dialog.acct .acct-alt button { background: none; border: 0; padding: 2px 0; color: var(--accent); font-weight: 600; }
dialog.acct .acct-menu { display: flex; flex-direction: column; gap: 8px; margin-bottom: 14px; }
dialog.acct .acct-menu button { text-align: left; padding: 12px 14px; font-size: 1rem; }
dialog.acct .acct-menu small { display: block; font-weight: 400; color: var(--muted); font-size: .82rem; margin-top: 2px; }
dialog.acct button.danger { background: #c0392b; color: #fff; border-color: transparent; }
dialog.acct .acct-alt a, dialog.acct .acct-legal a { color: var(--accent); font-weight: 600; padding: 2px 0; }
dialog.acct .acct-legal { font-size: .88rem; } dialog.acct .acct-legal a + a { margin-left: 14px; }
dialog.acct .acct-alt button.acct-del { color: var(--err, #c0392b); }
dialog.acct .acct-code .acct-msg { margin: 8px 0; }
dialog.acct .acct-code .acct-msg:empty { display: none; }
dialog.acct .acct-code { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--line); }
dialog.acct #acctPassTip { margin: 4px 0 0; font-size: .8rem; color: var(--muted); }
dialog.acct .acct-pw { display: block; position: relative; }
dialog.acct .acct-pw input { padding-right: 48px; }
dialog.acct .acct-pw button.acct-eye { position: absolute; right: 2px; top: 0; bottom: 10px; width: 44px; padding: 0; border: 0; background: none; color: var(--muted); display: flex; align-items: center; justify-content: center; }
dialog.acct form.acct-wait label, dialog.acct form.acct-wait .acct-pw, dialog.acct form.acct-wait input, dialog.acct form.acct-wait #acctWhy, dialog.acct form.acct-wait #acctSend, dialog.acct form.acct-wait .acct-alt { display: none; }
dialog.acct #acctCode { font-size: 1.3rem; letter-spacing: .25em; text-align: center; }
.acct-nudge, .acct-nudge * { box-sizing: border-box; }
.acct-nudge { position: fixed; left: 50%; bottom: calc(84px + env(safe-area-inset-bottom, 0px)); transform: translate(-50%, 16px); z-index: 2400; width: min(380px, calc(100vw - 32px));
  background: var(--panel); color: var(--fg); border: 1px solid var(--line); border-radius: 14px; padding: 14px; box-shadow: 0 8px 28px rgba(0,0,0,.28); opacity: 0; transition: opacity .2s, transform .2s; font: inherit; }
.acct-nudge.on { opacity: 1; transform: translate(-50%, 0); }
.acct-nudge p { margin: 0 0 10px; font-size: .9rem; color: var(--muted); line-height: 1.35; }
.acct-nudge strong { display: block; color: var(--fg); font-size: 1rem; margin-bottom: 2px; }
.acct-nudge .acct-row { display: flex; gap: 8px; justify-content: flex-end; align-items: center; }
.acct-nudge button { margin: 0; min-height: 40px; line-height: 1.2; font: inherit; font-weight: 600; padding: 8px 14px; border-radius: 9px; border: 1px solid var(--line); background: var(--chip); color: var(--fg); cursor: pointer; }
.acct-nudge button.go { background: var(--accent); color: var(--accent-fg, #fff); border-color: transparent; }
dialog.acct .acct-cap { margin: 0 0 4px; }
dialog.acct .acct-cap:empty { display: none; }
dialog.acct label { display: block; font-size: .8rem; font-weight: 600; color: var(--muted); margin-bottom: 3px; }
dialog.acct .acct-out-row { justify-content: space-between; align-items: center; }
.acct-cover { position: fixed; inset: 0; z-index: 5000; display: flex; align-items: center; justify-content: center; padding: 24px; background: var(--bg); color: var(--fg); font-size: 1.05rem; font-weight: 600; text-align: center; }
.acct-toast { position: fixed; left: 50%; transform: translateX(-50%); bottom: calc(84px + env(safe-area-inset-bottom, 0px)); z-index: 3000; width: min(420px, calc(100vw - 32px)); box-sizing: border-box; background: var(--panel, #fff); color: var(--fg, #111); border: 1px solid var(--line, #ccc); border-radius: 12px; padding: 12px 14px; box-shadow: 0 8px 30px rgba(0,0,0,.25); font-size: .92rem; }`;
  document.head.appendChild(css);

  const box = document.createElement("dialog");
  box.className = "acct";
  box.innerHTML = `
<form method="dialog" id="acctIn">
  <h2 id="acctHead">Sign in</h2>
  <p id="acctNeed" hidden></p>
  <p id="acctWhy">Optional. Signing in saves your settings, rides, pins and trips to your account so they're on every device. Everything else works the same without it.</p>
  <label for="acctEmail">Email</label>
  <input type="email" id="acctEmail" placeholder="you@example.com" autocomplete="email" required>
  <label for="acctPass">Password</label>
  <span class="acct-pw"><input type="password" id="acctPass" autocomplete="current-password" minlength="6"><button type="button" class="acct-eye" aria-label="Show password" aria-pressed="false"></button></span>
  <p id="acctPassTip" hidden>At least 8 characters. Pick a new one, not your email password.</p>
  <div id="acctCaptcha" class="acct-cap"></div>
  <p class="acct-msg" id="acctMsg" role="status"></p>
  <p class="acct-legal" id="acctLegal" hidden><a href="privacy.html">Privacy</a> <a href="terms.html">Terms</a></p>
  <div class="acct-row"><button type="button" data-close>Not now</button><button type="submit" class="go" id="acctSend">Sign in</button></div>
  <div class="acct-alt"><button type="button" id="acctNew">New here? Create an account</button><button type="button" id="acctHave" hidden>Already have an account? Sign in</button><button type="button" id="acctLink">Forgot password? Email me a code</button></div>
  <div id="acctCodeBox" class="acct-code" hidden>
    <label for="acctCode">Code from the email</label>
    <input type="text" id="acctCode" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="12345678" data-kb-with="acctCodeGo">
    <p class="acct-msg" id="acctCodeMsg" role="status"></p>
    <div class="acct-row"><button type="button" class="go" id="acctCodeGo">Sign in with the code</button></div>
  </div>
</form>
<div id="acctOut" hidden>
  <div id="acctMenu">
    <h2>Your account</h2>
    <p>Signed in as <strong id="acctWho"></strong>. Your settings, rides and trail folders are saved to your account.</p>
    <p class="acct-msg" id="acctSync" role="status"></p>
    <div class="acct-menu">
      <button type="button" id="acctGoFolders"><span aria-hidden="true">📁</span> My trails<small>To ride, Ridden, your folders, saved routes and rides</small></button>
      <button type="button" id="acctGoSettings"><span aria-hidden="true">⚙️</span> Settings<small>Name, email, password, your data</small></button>
    </div>
    <div class="acct-row acct-out-row"><button type="button" id="acctSignOutTop">Sign out</button><button type="button" class="go" data-close>Done</button></div>
  </div>
  <div id="acctSettings" hidden>
    <h2>Settings</h2>
    <p class="acct-msg" id="acctSetMsg" role="status"></p>
    <label for="acctName">Your name</label>
    <input type="text" id="acctName" autocomplete="name" maxlength="40" placeholder="What friends see, e.g. on live location">
    <div class="acct-row" style="margin-bottom:12px"><button type="button" id="acctSetName">Save name</button></div>
    <label for="acctNewEmail">Email</label>
    <input type="email" id="acctNewEmail" pattern="[^@ ]+@[^@ ]+[.][^@ ]{2,}" title="Enter a full email, like you@example.com" autocomplete="email">
    <div class="acct-row" style="margin-bottom:12px"><button type="button" id="acctSetEmail">Change email</button></div>
    <label for="acctNewPass">New password</label>
    <span class="acct-pw"><input type="password" id="acctNewPass" autocomplete="new-password" minlength="8" placeholder="At least 8 characters"><button type="button" class="acct-eye" aria-label="Show password" aria-pressed="false"></button></span>
    <div class="acct-row" style="margin-bottom:12px"><button type="button" id="acctSetPass">Save password</button></div>
    <label>Your data</label>
    <div class="acct-row" style="margin-bottom:12px;justify-content:flex-start"><button type="button" id="acctExport">Download my data</button></div>
    <div class="acct-row"><button type="button" id="acctBack">← Back</button><button type="button" id="acctSignOut">Sign out</button></div>
    <div class="acct-alt"><a href="privacy.html">Privacy</a> <a href="terms.html">Terms</a><button type="button" id="acctDel" class="acct-del">Delete my account</button></div>
  </div>
  <div id="acctDelBox" hidden>
    <h2>Delete account?</h2>
    <p>This deletes your account and everything saved to it: settings, rides and their photos, saved routes, spots, trail reports, grades, photos and trails you added. It can't be undone.</p>
    <p>Things saved only on this phone stay until you delete the app. You can make a new account any time.</p>
    <p class="acct-msg" id="acctDelMsg" role="status"></p>
    <div class="acct-row"><button type="button" id="acctDelNo">Keep my account</button><button type="button" class="danger" id="acctDelYes">Delete everything</button></div>
  </div>
</div>`;
  document.body.appendChild(box);
  const q = (id) => box.querySelector("#" + id);
  // Show or hide the password being typed (alex 2026-11-21: "the option so we can see the hidden password"). Line
  // drawings, no emoji: an open eye shows it, a crossed-out eye hides it again.
  const EYE = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7c2 0 3.7.7 5.1 1.6M22 12s-3.6 7-10 7c-2 0-3.7-.7-5.1-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18"/></svg>';
  function showPass(btn, on) {
    const inp = btn.previousElementSibling;
    inp.type = on ? "text" : "password";
    btn.innerHTML = on ? EYE_OFF : EYE;
    btn.setAttribute("aria-label", on ? "Hide password" : "Show password");
    btn.setAttribute("aria-pressed", on ? "true" : "false");
  }
  const eyes = [...box.querySelectorAll(".acct-eye")];
  eyes.forEach((b) => {
    showPass(b, false);
    b.addEventListener("click", () => { const on = b.previousElementSibling.type === "password"; showPass(b, on); b.previousElementSibling.focus(); });
  });
  const hidePasses = () => eyes.forEach((b) => showPass(b, false));
  box.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => box.close()));
  box.addEventListener("click", (e) => { if (e.target === box) box.close(); });
  box.addEventListener("close", () => hidePasses());

  const buttons = [];
  document.querySelectorAll("[data-account-slot]").forEach((slot) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "linkish acct-btn";
    b.addEventListener("click", openBox);
    slot.appendChild(b); buttons.push(b);
  });
  // The rider's name (Settings → Your name), kept on the account (user_metadata.name), so it follows them to every device.
  const nameOf = (u) => ((u && u.user_metadata && u.user_metadata.name) || "").trim();
  api.name = () => nameOf(api.user);
  // The person this device's saved sign-in belongs to (what the library keeps), for the button before it loads.
  function savedUser() { try { const t = JSON.parse(lsGet(TOKEN) || "null"); return (t && t.user) || null; } catch { return null; } }
  function paintButtons() {
    buttons.forEach((b) => {
      // Signed in, or still signed in on this device while the account can't be reached (no signal): Account, not Sign in.
      const u = api.user || savedUser();
      if (u) { b.innerHTML = `<span class="acct-dot" aria-hidden="true"></span>Account`; b.querySelector(".acct-dot").textContent = (nameOf(u) || u.email || "?")[0]; b.title = u.email || ""; }
      else { b.textContent = "Sign in"; b.title = "Optional: save your settings and rides to an account"; }
    });
  }
  paintButtons();
  function openBox() {
    api.load();
    q("acctIn").hidden = !!api.user; q("acctOut").hidden = !api.user;
    if (api.user) showSettings(false);
    else {
      q("acctMsg").textContent = ""; q("acctMsg").className = "acct-msg"; q("acctCode").value = ""; setMode("in");
      if (!q("acctEmail").value) q("acctEmail").value = codeWait() || lsGet(LAST_EMAIL) || (savedUser() || {}).email || "";
      if (hasToken()) resume();
    }
    if (!box.open) box.showModal();
    if (!api.user) capReady();   // the person check loads only once the sign-in box is open
  }
  // The box opened while this device still has its sign-in, but the library hasn't (re)loaded it yet, often because
  // it couldn't reach the account with no signal. Try once more instead of asking for the password again.
  let resuming = null;
  function resume() {
    const seq = modeSeq;   // the person switches screens (Create an account) or reopens the box: leave it as they set it
    say("Checking your sign-in…");
    q("acctSend").disabled = true;
    resuming = resuming || (async () => {
      await api.load();
      if (!api.user && api.client && hasToken()) {
        const r = await api.client.auth.refreshSession().catch(() => null);
        const u = r && r.data && r.data.session ? r.data.session.user : null;
        if (u) setUser(u);
      }
    })().finally(() => { resuming = null; });
    // With no signal the library keeps retrying for a long time: answer after a few seconds. If it gets through later,
    // the box still switches to the account by itself (setUser).
    Promise.race([resuming, new Promise((r) => setTimeout(r, 5000))]).then(() => {
      q("acctSend").disabled = false;
      if (api.user || !box.open || q("acctIn").hidden || seq !== modeSeq) return;   // signed in: setUser already showed the account
      if (!hasToken()) { setMode("in"); return; }   // the account ended this sign-in: the form, to sign in again
      q("acctIn").classList.add("acct-wait"); q("acctHead").textContent = "Signed in";
      say("You're signed in on this device, but your account can't be reached right now (no signal?). Everything saved here keeps working. Try again with signal.");
    });
  }
  // Two screens in one box (alex 2026-11-08: "when you click on Create an account it should open a new window and start
  // creating an account"): Sign in, and Create an account with its own heading and big button. need: the reason an
  // account is needed (api.require), shown on both screens.
  let mode = "in", need = "", modeSeq = 0;
  const HAD = "trailfinder-had-account";   // this device was signed in before: open on Sign in, not Create an account
  function setMode(m) {
    mode = m; modeSeq++; hidePasses();
    q("acctIn").classList.remove("acct-wait");
    const nu = m === "new";
    // A new account needs a full email (with a dot after the @); signing in still takes any email an older account has.
    const em = q("acctEmail"); if (nu) { em.pattern = "[^@ ]+@[^@ ]+[.][^@ ]{2,}"; em.title = "Enter a full email, like you@example.com"; } else { em.removeAttribute("pattern"); em.removeAttribute("title"); }
    q("acctHead").textContent = nu ? (need ? "Create a free account" : "Create an account") : (need ? "Sign in to save maps offline" : "Sign in");
    q("acctNeed").hidden = !need; q("acctNeed").textContent = need;
    q("acctWhy").hidden = !!need;
    q("acctWhy").textContent = nu ? "Free. Just your email and a password you pick. Your settings, rides, pins and trips are then saved to your account and on every device."
      : "Optional. Signing in saves your settings, rides, pins and trips to your account so they're on every device. Everything else works the same without it.";
    q("acctSend").textContent = nu ? "Create account" : "Sign in";
    q("acctPass").autocomplete = nu ? "new-password" : "current-password";
    q("acctPass").placeholder = nu ? "Pick a password" : "";
    q("acctPass").minLength = nu ? 8 : 6;   // passwords made before 2026-11-22 can be 6 or 7 long
    if (box.open) capReady();
    q("acctPassTip").hidden = q("acctLegal").hidden = !nu;
    q("acctNew").hidden = nu; q("acctHave").hidden = !nu; q("acctLink").hidden = nu;
    const sent = !nu && codeWait();   // a new account may be someone else's: "Already have an account? Sign in" shows it
    q("acctCodeBox").hidden = !(sent || (!nu && codeAsked));
    say(capAsk ? CAP_TAP : sent ? `We emailed a code to ${sent}. Type it below. Can't find it? Check your junk folder too.` : "");
  }
  function showSettings(on) {
    q("acctMenu").hidden = on; q("acctSettings").hidden = !on; q("acctDelBox").hidden = true;
    if (!on) q("acctWho").textContent = api.name() ? `${api.name()} (${api.user.email || ""})` : api.user.email || "";
    if (on) { q("acctNewEmail").value = api.user.email || ""; q("acctName").value = api.name(); q("acctSetMsg").textContent = ""; }
  }
  q("acctGoSettings").addEventListener("click", () => showSettings(true));
  q("acctBack").addEventListener("click", () => showSettings(false));
  // The map page shows the folders (index.html listens for "tf:open-folders"); other pages go there.
  q("acctGoFolders").addEventListener("click", () => {
    box.close();
    const ev = new CustomEvent("tf:open-folders", { detail: { handled: false } });
    window.dispatchEvent(ev);
    if (!ev.detail.handled) { if (window.tfToMap) window.tfToMap("#folders"); else location.href = "./#folders"; }   // tfToMap: page-over.js
  });
  api.open = openBox;
  // Something that needs an account (alex 2026-11-04: "if you want to save a map offline you need an account").
  // Resolves true once the person is signed in (straight away if they already are, or have a saved sign-in on this
  // device, even with no signal), false if they close the box. why: what the account is for, shown in the box.
  api.require = (why) => {
    if (api.signedIn() || !api.enabled) return Promise.resolve(true);
    return new Promise((resolve) => {
      openBox();
      need = why || "You need a free account for this.";
      setMode(lsGet(HAD) || codeWait() ? "in" : "new");
      let done = false;
      const finish = (ok) => {
        if (done) return; done = true;
        window.removeEventListener("tf:account", onIn); box.removeEventListener("close", onClose);
        need = ""; setMode("in");
        resolve(ok);
      };
      const onIn = (e) => { if (e.detail) { if (box.open) box.close(); finish(true); } };
      const onClose = () => setTimeout(() => finish(!!api.user), 1500);   // a sign-in can close the box just before tf:account
      window.addEventListener("tf:account", onIn); box.addEventListener("close", onClose);
    });
  };
  api.setSyncNote = (text) => { q("acctSync").textContent = text || ""; };

  // ---------- Supabase ----------
  // The sign-in library is about 170 KB, so it loads only when it's needed: a saved sign-in on this device, or
  // the rider opening the sign-in box or a trail's reports (api.load). Signed-out visits skip it.
  let libLoad = null;
  // A sign-in in the address is never used: someone could send a link holding THEIR sign-in, and one tap then saved this
  // phone's settings and rides to their account (security check 2026-12-30, scripts/sign-in-link-test.mjs). It's taken
  // out of the address; codes are typed in, and after a "change my email" link this device asks for its own fresh sign-in.
  const fromLink = /(access|refresh)_token/.test(location.href);
  if (fromLink) history.replaceState(history.state, "", location.pathname);
  api.load = () => libLoad || (libLoad = new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = LIB;
    s.onload = async () => {
      try {
        api.client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
        const { data } = await api.client.auth.getSession();
        if (!data.session && !hasToken()) opened = false;   // the saved sign-in has ended
        setUser(data.session ? data.session.user : null);
        api.client.auth.onAuthStateChange((_ev, session) => {
          if (!session && !hasToken()) opened = false;
          setUser(session ? session.user : null);
          // The box said "signed in, can't be reached" and the account has since ended that sign-in: the form again.
          if (!session && !hasToken() && q("acctIn").classList.contains("acct-wait")) setMode("in");
        });
        if (fromLink && data.session) api.client.auth.refreshSession().catch(() => {});   // the new email, in its own time
      } catch (e) { console.warn("Sign-in unavailable:", e); }
      resolve(api.user);
    };
    s.onerror = () => { buttons.forEach((b) => { b.hidden = true; }); resolve(null); };
    document.head.appendChild(s);
  }));
  const savedSession = hasToken();
  let opened = savedSession;
  // Signed in on this device, even with no signal (reports.js keeps reports for later). Read fresh each time, so a
  // sign-in after the page opened counts too.
  Object.defineProperty(api, "savedSession", { get: hasToken, enumerable: true });
  api.ready = savedSession ? (window.tfShown ? window.tfShown.then(api.load) : api.load()) : Promise.resolve(null);   // tfShown: a page got ready out of sight asks nothing before it shows (page-over.js)

  function setUser(user) {
    const was = api.user ? api.user.id : null, now = user ? user.id : null;
    api.user = user;
    if (user) { codeSentTo = null; codeAsked = false; lsSet("tf:codeWait", null); }
    paintButtons();
    if (was === now) { if (user && user.email) lsSet(LAST_EMAIL, user.email); return; }   // a changed email
    if (!was && now && box.open) openBox();
    // Signed in here and now, not a sign-in this page opened with (which can also come late, on a weak signal).
    const here = now && !opened && !api.over;   // over: signed in on a page over the map (page-over.js)
    opened = api.over = false;
    if (now) { api.sync(); if (here) justSignedIn(); lsSet(HAD, "1"); lsSet(DEVICE, "1"); if (user.email) lsSet(LAST_EMAIL, user.email); }
    window.dispatchEvent(new CustomEvent("tf:account", { detail: user }));
  }

  // Person check (security check 2026-11-21): Cloudflare Turnstile on sign-in, new account and email code, so scripts
  // can't guess passwords or make accounts in bulk. Off while CAPTCHA_KEY is empty. The site key is public, like the
  // database key above; the secret key is only in Supabase (Authentication, Attack Protection). Cloudflare serves
  // api.js only from its own address, so it can't be copied into vendor/. The sign-in is sent even when no answer came:
  // Supabase decides, so a phone that can't show the check still signs in while CAPTCHA is off there. Before CAPTCHA is
  // switched on in Supabase, check the box answers in the iPhone app (app-bound domains, Info.plist) and Android app.
  const CAPTCHA_KEY = "0x4AAAAAAGMqoQ4EVOz5RF2w";   // widget "Trail Finder sign-in" (alex 2026-11-21), trailfinderapp.ca + www
  const CAP_TAP = "Tick the box above to show you're a person.";
  const CAP_MSG = "Couldn't check that you're a person. Wait a moment and try again. If it keeps happening, write to trailfinder.help@outlook.com.";
  let capLoad = null, capId = null, capToken = null, capAsk = false, capTapAt = 0, capWait = [], capErr = "";
  function capReady() {
    if (!CAPTCHA_KEY) return Promise.resolve();
    if (!capLoad) capLoad = new Promise((ok, no) => {
      if (window.turnstile) return ok();
      const s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"; s.async = true;
      s.onload = ok; s.onerror = () => { capLoad = null; capErr = "didn't load"; no(new Error("person check didn't load")); };
      document.head.appendChild(s);
    });
    return capLoad.then(() => {
      if (capId != null || !window.turnstile) return;
      // Each answer works once: it goes to the first sign-in waiting for one, or is kept for the next. An error ends every wait.
      const done = (t) => { if (!t) { capToken = null; capWait.slice().forEach((f) => f(null)); } else if (capWait.length) capWait[0](t); else capToken = t; };
      capId = window.turnstile.render(q("acctCaptcha"), {
        sitekey: CAPTCHA_KEY, appearance: "interaction-only", size: "flexible", "refresh-expired": "auto",
        callback: (t) => { capAsk = false; capErr = ""; done(t); }, "expired-callback": () => { capToken = null; },
        "error-callback": (code) => { capAsk = false; capErr = `error ${code || "?"}`; done(null); return true; },
        // Cloudflare wants a tap this time: the box shows itself, and the sign-in waits for it.
        "before-interactive-callback": () => { capAsk = true; if (capWait.length) say(CAP_TAP); },
        "after-interactive-callback": () => { capAsk = false; capTapAt = Date.now(); },
      });
    }).catch(() => {});
  }
  // A fresh answer for one sign-in call (each answer works once), or null after an error, or 12 seconds with no answer
  // (2 minutes while the box waits for a tap).
  // Each sign-in reports how the check went in the usage log (only when the person shares how the app is used), so
  // alex can see it works on iPhone and Android before and after CAPTCHA is on: "sign-in check: answer" or why not.
  const capLog = (what, t0) => { try { const a = ["speed", `sign-in check: ${what}`, Date.now() - t0]; window.tfUse ? window.tfUse(...a) : (window.tfUseQ = window.tfUseQ || []).push(a); } catch {} };
  async function captcha() {
    const t0 = Date.now(), t = await captchaWait();
    if (CAPTCHA_KEY) capLog(t ? "answer" : capErr || (capAsk ? "waiting for a tap" : "no answer"), t0);
    capErr = "";   // the next sign-in reports only what happened after this one
    return t;
  }
  async function captchaWait() {
    if (!CAPTCHA_KEY) return null;
    await capReady();
    if (!window.turnstile || capId == null) { capErr = capErr || "didn't start"; return null; }
    if (!capToken && capAsk) say(CAP_TAP);
    let t = capToken;
    capToken = null;
    if (!t) t = await new Promise((ok) => {
      const t0 = Date.now(), end = (v) => { clearInterval(iv); const i = capWait.indexOf(end); if (i >= 0) capWait.splice(i, 1); ok(v); };
      // Just ticked: the answer follows within a few seconds, so keep waiting for it.
      const iv = setInterval(() => { const now = Date.now(); if (now - t0 > 120000 || (now - t0 > 12000 && !capAsk && now - capTapAt > 8000)) end(null); }, 500);
      capWait.push(end);
    });
    try { window.turnstile.reset(capId); } catch {}
    return t;
  }
  const withCap = (t, o = {}) => (t ? { ...o, captchaToken: t } : o);
  function say(text, err) { const m = q("acctMsg"); m.textContent = text; m.className = "acct-msg" + (err ? " err" : ""); q("acctCodeMsg").textContent = ""; q("acctCodeMsg").className = "acct-msg"; }
  async function creds() {
    const email = q("acctEmail").value.trim(), password = q("acctPass").value;
    await api.load();
    if (!api.client) { say("Sign-in isn't available right now. Try again later.", true); return null; }
    if (!q("acctEmail").reportValidity()) return null;
    return { email, password };
  }
  const redirect = () => location.origin + location.pathname;
  q("acctIn").addEventListener("submit", async (e) => {
    e.preventDefault();
    hidePasses();   // back to a password field, so the phone's password keeper offers to save it
    if (mode === "new") return createAccount();
    const c = await creds(); if (!c) return;
    if (!c.password) { say("Type your password. No account yet? Tap \u201cNew here? Create an account\u201d.", true); q("acctPass").focus(); return; }
    q("acctSend").disabled = true; say("Signing in…");
    const cap = await captcha();
    const { error } = await api.client.auth.signInWithPassword({ ...c, options: withCap(cap) });
    q("acctSend").disabled = false;
    if (!error) box.close();
    else if (/captcha/i.test(error.message)) say(CAP_MSG, true);
    else if (/invalid/i.test(error.message)) say("Wrong email or password. New here? Tap Create an account below.", true);
    else if (/not confirmed/i.test(error.message)) say("This account isn't confirmed yet. Tap \u201cForgot password? Email me a code\u201d to get in.", true);
    else say(error.message, true);
  });
  q("acctNew").addEventListener("click", () => { setMode("new"); q("acctEmail").focus(); });
  q("acctHave").addEventListener("click", () => { setMode("in"); q("acctEmail").focus(); });
  async function createAccount() {
    const c = await creds(); if (!c) return;
    if (c.password.length < 8) { say("Pick a password of at least 8 characters.", true); q("acctPass").focus(); return; }
    q("acctSend").disabled = true; say("Creating your account…");
    const cap = await captcha();
    const { data, error } = await api.client.auth.signUp({ ...c, options: withCap(cap, { emailRedirectTo: redirect() }) });
    q("acctSend").disabled = false;
    // An email that already has an account: no error, but a user with no identities (or "already registered").
    const taken = (error && /already|registered|exists/i.test(error.message)) || (!error && data.user && data.user.identities && !data.user.identities.length);
    if (error && /captcha/i.test(error.message)) say(CAP_MSG, true);
    else if (taken) { setMode("in"); say("You already have an account with this email. Type your password and tap Sign in.", false); q("acctPass").focus(); }
    else if (error && /rate|seconds/i.test(error.message)) tooMany("Too many tries just now.");
    else if (error) say(/sending|email.*(send|deliver)|smtp/i.test(error.message) ? "We couldn't send the email to finish your account just now. Try again in a few minutes. If it keeps happening, write to trailfinder.help@outlook.com." : error.message, true);
    else if (data.session) { box.close(); toast("Your account is ready. You're signed in."); }
    else { codeFor(c.email); say(`Almost done: we emailed a code to ${c.email}. Type it below. Can't find it? Check your junk folder too.`); }
  }
  function toast(text) {
    const t = document.createElement("div");
    t.className = "acct-toast"; t.setAttribute("role", "status"); t.textContent = text;
    document.body.appendChild(t); setTimeout(() => t.remove(), 4000);
  }
  q("acctLink").addEventListener("click", async () => {
    const c = await creds(); if (!c) return;
    q("acctLink").disabled = true; say("Sending…");
    const cap = await captcha();
    const { error } = await api.client.auth.signInWithOtp({ email: c.email, options: withCap(cap, { emailRedirectTo: redirect() }) });
    q("acctLink").disabled = false;
    if (error && /captcha/i.test(error.message)) say(CAP_MSG, true);
    else if (error && /rate|seconds/i.test(error.message)) tooMany("Too many emails just now.");
    else if (error) say(/sending|smtp/i.test(error.message) ? "We couldn't send the email just now. Try again in a few minutes. If it keeps happening, write to trailfinder.help@outlook.com." : error.message, true);
    else { codeFor(c.email); say(`We emailed a code to ${c.email}. Type it below. Can't find it? Check your junk folder too. Once you're in, you can set a new password under Account → Settings.`); }
  });
  // Sign in with the code from the email (alex 2026-11-03). The iPhone app can't catch email links (they open Safari,
  // so the rider got signed in there, not in the app); a code typed into the app works everywhere. The email has
  // no link (alex 2026-12-29: its tracked link looked like junk mail). Needs {{ .Token }} in the Supabase "Magic link" and
  // "Confirm sign up" emails (supabase/email-setup.md).
  // The email waiting for its code stays on the device for an hour (as long as a code lasts), so the code box is still
  // there when the box is closed or the page reloads while the rider looks in their mail.
  // codeSentTo keeps it for this page too, for a browser that blocks storage.
  let codeBusy = false;
  let codeSentTo = null, codeAsked = false;   // codeAsked: "Too many emails" said to type a code, so its box stays
  function codeWait() {
    let w = null;
    try { w = JSON.parse(lsGet("tf:codeWait")); } catch {}
    w = w || codeSentTo;
    return w && Date.now() - w.at < 3600e3 && w.email || "";
  }
  function codeFor(email) { codeSentTo = { email, at: Date.now() }; lsSet("tf:codeWait", JSON.stringify(codeSentTo)); q("acctCodeBox").hidden = false; q("acctCode").value = ""; setTimeout(() => q("acctCode").focus(), 50); }
  // The code may have come already, asked for on another device or before a reload: always a place to type it.
  function tooMany(what) { codeAsked = true; q("acctCodeBox").hidden = false; say(`${what} If you already have a code, type it below. If not, wait a minute and try again.`, true); }
  const codeIn = () => q("acctCode").value.replace(/\D/g, "");
  // What happens to the code is said right by its box: the message higher up can be out of view with the keyboard open.
  function sayCode(text, err) { const m = q("acctCodeMsg"); m.textContent = text; m.className = "acct-msg" + (err ? " err" : ""); if (window.tfKbFit) window.tfKbFit(); }
  async function useCode() {
    const token = codeIn(), typed = q("acctEmail").value.trim();
    // The address the code went to, whatever the Email field says since; then the one in the field, for a code asked
    // for on another device.
    const emails = [...new Set([codeWait(), typed].filter(Boolean))];
    if (!token && q("acctCodeMsg").classList.contains("err")) { q("acctCode").focus(); return; }   // just refused: keep saying why
    if (token.length < 6) { sayCode("Type the whole code from the email.", true); q("acctCode").focus(); return; }
    if (!emails.length) { q("acctEmail").reportValidity(); return; }
    if (codeBusy) return;
    codeBusy = q("acctCodeGo").disabled = true; sayCode("Checking the code…");
    let refused = false;
    try { refused = await checkCode(token, emails); } finally { codeBusy = q("acctCodeGo").disabled = false; }
    if (api.user || !box.open) return;
    // A code corrected meanwhile is checked in its turn. A refused one goes, so the next one pastes into an empty box
    // (it stays when no code was asked for here: the Email field may be what is wrong).
    if (codeIn() !== token) autoCode(); else if (refused && codeWait()) q("acctCode").value = "";
  }
  async function checkCode(token, emails) {
    await api.load();
    if (!api.client) { sayCode("Sign-in isn't available right now. Try again later.", true); return; }
    // "email" covers the sign-in and the new-account emails; older projects send new accounts a "signup" code.
    let error = null;
    const refused = () => !!error && /expired|invalid/i.test(error.message);
    for (const email of emails) {
      ({ error } = await api.client.auth.verifyOtp({ email, token, type: "email" }));
      if (refused()) ({ error } = await api.client.auth.verifyOtp({ email, token, type: "signup" }));
      if (!refused()) break;   // no signal, too many tries: say that, not "wrong code"
    }
    if (error) sayCode(refused() ? "That code didn't work or is too old. Check the newest email, or tap \u201cEmail me a code\u201d again." : error.message, true);
    else box.close();
    return refused();
  }
  q("acctCodeGo").addEventListener("click", useCode);
  // All 8 numbers in (typed, pasted or filled in by the phone): signs in by itself (alex 2026-12-30:
  // the button was behind the keyboard, and the box had to be opened again).
  function autoCode() { if (codeIn().length === 8) useCode(); }
  q("acctCode").addEventListener("input", autoCode);
  q("acctCode").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); useCode(); } });
  const setMsg = (text) => { q("acctSetMsg").textContent = text; };
  // A clear answer right under the button that was tapped (alex 2026-11-08: "once you change your password you should
  // have a confirmation it worked"): green box with a check, or a red one, and the button says ✓ Saved for a moment.
  function answer(btnId, text, err) {
    const row = q(btnId).closest(".acct-row");
    let p = row.nextElementSibling;
    if (!p || !p.classList.contains("acct-ok")) { p = document.createElement("p"); p.setAttribute("role", "status"); row.after(p); }
    p.className = "acct-ok" + (err ? " err" : ""); p.textContent = text;
    clearTimeout(p._t); p._t = setTimeout(() => p.remove(), 10000);
    if (!err) { const b = q(btnId), was = b.dataset.label || (b.dataset.label = b.textContent); b.textContent = "\u2713 Saved"; setTimeout(() => { b.textContent = was; }, 2500); }
  }
  q("acctSetPass").addEventListener("click", async () => {
    hidePasses();
    const pw = q("acctNewPass").value;
    if (pw.length < 8) { answer("acctSetPass", "Passwords need at least 8 characters.", true); q("acctNewPass").focus(); return; }
    q("acctSetPass").disabled = true;
    const { error } = await api.client.auth.updateUser({ password: pw });
    q("acctSetPass").disabled = false;
    if (error) { answer("acctSetPass", /same|different/i.test(error.message) ? "That's already your password. Pick a different one." : "Couldn't change the password: " + (window.tfErrText ? window.tfErrText(error.message) : error.message) + ".", true); return; }
    q("acctNewPass").value = "";
    answer("acctSetPass", "Password changed. Next time, sign in with your email and this new password.");
  });
  q("acctSetName").addEventListener("click", async () => {
    const name = q("acctName").value.trim().slice(0, 40);
    const { data, error } = await api.client.auth.updateUser({ data: { name } });
    if (error) { answer("acctSetName", "Couldn't save the name: " + (window.tfErrText ? window.tfErrText(error.message) : error.message) + ".", true); return; }
    if (data && data.user) api.user = data.user;
    paintButtons();
    try { if (name && !localStorage.getItem("tf:liveName")) localStorage.setItem("tf:liveName", JSON.stringify(name)); } catch {}
    answer("acctSetName", name ? `Name saved. Friends will see \u201c${name}\u201d.` : "Name removed.");
  });
  // Download my data (privacy laws, e.g. Quebec's Law 25: people can get a copy of what we keep about them). One JSON
  // file: the account, every row saved to it, links to its photos (good for 7 days), and this device's settings.
  // Strava keys and other secrets are never in it.
  q("acctExport").addEventListener("click", async () => {
    const b = q("acctExport"), uid = api.user && api.user.id, c = api.client;
    if (!uid) return;
    b.disabled = true; setMsg("Gathering your data…");
    try {
      const out = { made_by: "Trail Finder", made_at: new Date().toISOString(),
        account: { email: api.user.email, name: api.name() || null, created_at: api.user.created_at, last_sign_in_at: api.user.last_sign_in_at } };
      const tables = { settings: "settings", rides: "rides", saved_spots_and_pins: "ski_points", trail_reports: "trail_reports", road_reports: "road_reports", trail_grades: "trail_grades",
        trail_photos: "trail_photos", trails_you_added: "rider_trails", trail_votes: "rider_trail_votes", reports_of_bad_content: "content_flags" };
      for (const [name, table] of Object.entries(tables)) {
        const { data, error } = await c.from(table).select("*").eq("user_id", uid).limit(5000).then((r) => r, (e) => ({ error: e }));
        if (!error && data && data.length) out[name] = data;
      }
      const photos = [];
      for (const bucket of ["ride-photos", "point-photos"]) {
        const files = await listFiles(bucket, uid).catch(() => []);
        for (let i = 0; i < files.length; i += 100) {
          const { data } = await c.storage.from(bucket).createSignedUrls(files.slice(i, i + 100), 7 * 86400).then((r) => r, () => ({ data: null }));
          (data || []).forEach((f) => { if (f.signedUrl) photos.push({ file: `${bucket}/${f.path}`, link: f.signedUrl }); });
        }
      }
      (out.trail_photos || []).forEach((p) => { if (p.path) photos.push({ file: `trail-photos/${p.path}`, link: c.storage.from("trail-photos").getPublicUrl(p.path).data.publicUrl }); });
      if (photos.length) out.photos = photos;
      const device = {};
      try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/^tf:/.test(k) && k !== "tf:shareKey") device[k.slice(3)] = localStorage.getItem(k); } } catch {}
      out.this_device = device;
      const text = JSON.stringify(out, null, 1), fname = `trail-finder-my-data-${new Date().toISOString().slice(0, 10)}.json`;
      const file = typeof File === "function" ? new File([text], fname, { type: "application/json" }) : null;
      // Phones (and the iPhone app) save through the share sheet ("Save to Files"); computers download the file.
      if (file && navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
        await navigator.share({ files: [file], title: "My Trail Finder data" }).catch((e) => { if (e && e.name !== "AbortError") throw e; });
      } else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([text], { type: "application/json" })); a.download = fname;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }
      setMsg(`Your data is ready (${Math.max(1, Math.round(text.length / 1024))} KB). Photo links in it work for 7 days.`);
    } catch (e) { setMsg("Couldn't gather your data: " + (window.tfErrText ? window.tfErrText(e) : "something went wrong") + ". Try again in a minute."); }
    b.disabled = false;
  });
  q("acctSetEmail").addEventListener("click", async () => {
    const email = q("acctNewEmail").value.trim();
    if (!email || email === api.user.email || !q("acctNewEmail").reportValidity()) return;
    const { error } = await api.client.auth.updateUser({ email }, { emailRedirectTo: redirect() });
    if (error) answer("acctSetEmail", "Couldn't change the email: " + (window.tfErrText ? window.tfErrText(error.message) : error.message) + ".", true);
    else answer("acctSetEmail", `Almost done: check ${email} (and your old address) and tap the confirm links. The change happens after that.`);
  });
  // Sign out sits right in the Your account box (alex 2026-11-03) and again under Settings.
  // Signing out also takes the rider's own things off this device (alex 2026-11-03: signed out on the computer, Ridden,
  // Saved and folders were still there). They stay in the account and come back on the next sign-in. Map look (style,
  // sport, area, colours) stays, it isn't personal. Rides and pins that never went to the account (a Strava archive
  // kept on this device, or saved here before signing in) stay too: removing them would lose them for good.
  const PREFS = new Set(["months", "colorBy", "allTrails", "prime", "zone", "basemap4", "satNames", "nearKm", "track", "nameNear", "mode", "nameZone", "toride", "riddenMap", "newsSeen"]);
  // Personal things kept only on the device (not in SETTINGS): Strava link, pending reports/grades, alerts already
  // seen, the home spot, the friends' live groups looked at, route drafts, the friend/admin flags, notifications.
  const DEVICE_PERSONAL = ["strava", "stravaFolder", "stravaPending", "stravaState", "stravaReady", "stravaAsked", "liveGroups", "liveName", "caHome",
    "repQueue", "gradeQueue", "hiddenRiders", "loamAlerts", "fishAlerts", "avyAlerts", "findsScan", "findsCache", "myFindsNo", "plan", "planPicks",
    "loopWant", "loopSkip", "shareSent", "shareYes", "shareNo", "rideShapes", "riderTrailDraft", "whereRecent", "tripMe", "skiPlan", "motoPlan",
    "hikeGrades", "codeWait", "usageWho", "pushId", "pushSaved", "pushErr", "settingsAt", "settingsKeyAt"];
  api.personalKeys = () => [...SETTINGS.filter((k) => !PREFS.has(k)), ...DEVICE_PERSONAL].map((k) => "tf:" + k).concat(["tf-friend", "tf-admin", "tf:settingsNext"]);
  // Removes the records of an account from one of the app's IndexedDB stores (owner = account id). Never creates the
  // database: a device that never had it stays without it.
  const dropOwned = (dbName, store, also) => new Promise((resolve) => {
    let r;
    try { r = indexedDB.open(dbName); } catch { resolve(0); return; }
    r.onupgradeneeded = () => { try { r.transaction.abort(); } catch {} };
    r.onerror = () => resolve(0);
    r.onsuccess = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(store)) { db.close(); resolve(0); return; }
      const stores = [store].concat(also && db.objectStoreNames.contains(also.store) ? [also.store] : []);
      const tx = db.transaction(stores, "readwrite"), os = tx.objectStore(store);
      let n = 0;
      os.openCursor().onsuccess = (e) => {
        const c = e.target.result;
        if (!c) return;
        if (c.value && c.value.owner) {
          n++;
          if (stores.length > 1) {
            const idx = tx.objectStore(also.store).index(also.index);
            idx.openKeyCursor(IDBKeyRange.only(c.value.id)).onsuccess = (ev) => { const k = ev.target.result; if (k) { tx.objectStore(also.store).delete(k.primaryKey); k.continue(); } };
          }
          c.delete();
        }
        c.continue();
      };
      tx.oncomplete = () => { db.close(); resolve(n); };
      tx.onerror = tx.onabort = () => { db.close(); resolve(n); };
    };
  });
  // Recordings not saved in the last 7 days (navigate.js dropCurrent) carry no account: they leave with the rider, and so
  // does the iPhone app's copy of the ride storage (lost-ride.js).
  // count: only says how many there are.
  const dropUnsaved = (count) => new Promise((resolve) => {
    if (!count) try { const C = window.Capacitor; if (C && C.nativePromise) C.nativePromise("TrailGps", "rideCopy", { drop: true }).catch(() => {}); } catch {}
    let n = 0;
    let r;
    try { r = indexedDB.open("trail-finder-rides"); } catch { resolve(0); return; }
    r.onupgradeneeded = () => { try { r.transaction.abort(); } catch {} };
    r.onerror = () => resolve(0);
    r.onsuccess = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains("current")) { db.close(); resolve(0); return; }
      const tx = db.transaction("current", "readwrite"), os = tx.objectStore("current");
      os.openCursor().onsuccess = (e) => { const c = e.target.result; if (!c) return; if (c.value && c.value.dropped) { n++; if (!count) c.delete(); } c.continue(); };
      tx.oncomplete = tx.onerror = tx.onabort = () => { db.close(); resolve(n); };
    };
  });
  api.clearDevice = async () => {
    // Phone notifications follow the person: stop them for this device (they watched that rider's trails).
    const pushId = lsGet("tf:pushId");
    if (pushId && api.client) await api.client.rpc("push_delete", { p_id: pushId }).then(() => {}, () => {});
    try {
      const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
      const sub = reg && reg.pushManager && await reg.pushManager.getSubscription();
      if (sub) await sub.unsubscribe();
    } catch {}
    api.personalKeys().forEach((k) => lsSet(k, null));
    const rides = await dropOwned("trail-finder-rides", "rides", { store: "photos", index: "rideId" });
    await dropUnsaved();
    const pins = await dropOwned("trail-finder-points", "points");
    return { rides, pins };
  };
  async function signOut() {
    if (await dropUnsaved(true) && !confirm("The recordings you didn't save are only on this device, and signing out deletes them. Sign out anyway?")) return;
    const note = q("acctSync"), btns = [q("acctSignOut"), q("acctSignOutTop")];
    btns.forEach((b) => { b.disabled = true; });
    note.textContent = "Saving your last changes to your account…";
    // Anything changed here that isn't in the account yet goes up first, so taking it off this device loses nothing.
    const saved = await api.sync().catch(() => false);
    if (saved === false && !confirm("Your account didn't answer (no signal?). Changes made on this device since the last save will be lost if you sign out now.\n\nSign out anyway?")) {
      note.textContent = "Not signed out. Try again when you have signal.";
      btns.forEach((b) => { b.disabled = false; });
      return;
    }
    window.dispatchEvent(new CustomEvent("tf:signing-out", { detail: api.user }));
    // Off the device first, then sign out: friends.js reloads the page when the friend flag changes on sign-out, and
    // that reload must not cut the clean-up short. No sync runs in between (api.signingOut), so the emptied lists
    // never go up to the account.
    api.signingOut = true;
    await api.clearDevice();
    try { await api.client.auth.signOut(); } catch { await api.client.auth.signOut({ scope: "local" }).catch(() => {}); }
    lsSet(DEVICE, null); lsSet(LAST_EMAIL, null);
    try { sessionStorage.setItem("tf:signedOut", "1"); } catch {}
    // A fresh start, so nothing of the account is left in the open page either.
    (window.tfReload || (() => location.reload()))();
  }
  // Right after a sign-out: say what happened, once.
  try {
    if (sessionStorage.getItem("tf:signedOut")) {
      sessionStorage.removeItem("tf:signedOut");
      setTimeout(() => {
        const t = document.createElement("div");
        t.className = "acct-toast"; t.setAttribute("role", "status");
        t.textContent = "Signed out. Your saved trails, folders, rides and pins were taken off this device. They're still in your account.";
        document.body.appendChild(t);
        setTimeout(() => t.remove(), 6000);
      }, 600);
    }
  } catch {}
  q("acctSignOut").addEventListener("click", signOut);
  q("acctSignOutTop").addEventListener("click", signOut);

  // Delete my account (Apple rule 5.1.1): the rider's own photo files go first through Storage (folders named by the
  // user id), then delete_my_account() (supabase/delete-account.sql) removes the sign-in and every row tied to it.
  // Anonymous ride sharing has no account link, so its rides are taken back with the rider's share key.
  q("acctDel").addEventListener("click", () => {
    q("acctSettings").hidden = true; q("acctDelBox").hidden = false;
    q("acctDelMsg").textContent = ""; q("acctDelMsg").className = "acct-msg"; q("acctDelYes").disabled = false;
  });
  q("acctDelNo").addEventListener("click", () => showSettings(true));
  // must: a folder that can't be read is an error (the delete below), not an empty one (Download my data).
  async function listFiles(bucket, dir, must = false, depth = 0) {
    const { data, error } = await api.client.storage.from(bucket).list(dir, { limit: 1000 });
    if (error || !data) { if (must) throw new Error("your photos couldn't be read"); return []; }
    const out = [];
    for (const f of data) {
      const path = dir ? `${dir}/${f.name}` : f.name;
      if (f.id) out.push(path);
      else if (depth < 2) out.push(...await listFiles(bucket, path, must, depth + 1));   // a folder (rides: <user>/<ride>/)
    }
    return out;
  }
  // The database can only forget a photo, Storage is what wipes it: a photo that couldn't be wiped stops the delete, so
  // "Try again" still finds it (before 2026-12-31 it went on, and the file could stay behind with nothing leading to it).
  // Storage says yes and names only the files it really wiped, so the answer is counted. Photo search pictures the rider
  // confirmed sit in month folders with everyone else's: only their own are listed (supabase/photo-wipe.sql).
  async function removeMyFiles(uid) {
    for (const [bucket, dir] of [["ride-photos", uid], ["point-photos", uid], ["trail-photos", uid], ["trail-match-photos", ""]]) {
      const files = await listFiles(bucket, dir, true);
      for (let i = 0; i < files.length; i += 100) {
        const some = files.slice(i, i + 100), { data, error } = await api.client.storage.from(bucket).remove(some);
        if (error || (data || []).length < some.length) throw new Error("your photos couldn't be deleted");
      }
    }
  }
  q("acctDelYes").addEventListener("click", async () => {
    const msg = q("acctDelMsg"), yes = q("acctDelYes");
    yes.disabled = true; msg.className = "acct-msg"; msg.textContent = "Deleting…";
    try {
      const uid = api.user && api.user.id;
      if (!uid) throw new Error("you're not signed in");
      await removeMyFiles(uid);
      const key = jparse(lsGet("tf:shareKey"), null);   // share.js keeps it as JSON
      if (key) await api.client.rpc("unshare_all", { p_key: key }).then(() => {}, () => {});
      const { error } = await api.client.rpc("delete_my_account");
      if (error) throw error;
      ["tf:shareKey", "tf:shareOn", STAMP, KEYAT].forEach((k) => lsSet(k, null));
      window.dispatchEvent(new CustomEvent("tf:signing-out", { detail: api.user }));
      api.signingOut = true;
      await api.clearDevice();
      await api.client.auth.signOut({ scope: "local" }).catch(() => {});
      api.signingOut = false;
      lsSet(DEVICE, null); lsSet(LAST_EMAIL, null); q("acctEmail").value = ""; q("acctPass").value = "";
      setUser(null);
      msg.textContent = "Your account is deleted.";
      setTimeout(() => { box.close(); (window.tfReload || (() => location.reload()))(); }, 1800);   // nothing of the account left in the open page either
    } catch (e) {
      yes.disabled = false; msg.className = "acct-msg err";
      msg.textContent = "Couldn't delete the account: " + (window.tfErrText ? window.tfErrText(e) : "something went wrong") + ". Try again, or write to us from the Support page.";
    }
  });

  // ---------- settings ----------
  // Each device stamps every setting it changes (tf:settingsKeyAt), and a sync merges key by key: the newer change
  // wins, so changing the map style on the phone no longer wipes a route just saved on the computer. Saved routes
  // merge both devices' lists (deleted ones are remembered in tf:planGone). Syncs run on sign-in, after a change,
  // when the app comes back to the screen, and when a page asks (tfAccount.sync(), e.g. opening 📂 Saved).
  const KEYAT = "tf:settingsKeyAt";
  const jparse = (v, d) => { try { const x = JSON.parse(v); return x == null ? d : x; } catch { return d; } };
  // A saved list both devices add to: items by id, the newer edit wins, minus those deleted (tf:listGone) after their
  // last edit. sorted: newest first (else this device's order, then the account's new ones). max: the page's own cap.
  // past: the ones to leave out first when there are more than max (trips that are over, the oldest first; trip-core.js does the same)
  const tripPast = (t) => { const d = new Date(`${t.date}T12:00`); d.setDate(d.getDate() + (+t.nights || 0) + 1); return d < new Date() && !(t.plan && t.plan.sent && !t.plan.safe); };
  const listMerge = (key, idOf, whenOf, sorted, max, past) => (a, b, out) => {
    const gone = {};
    jparse(out.listGone, []).forEach((g) => { if (g && g.k === key && !(gone[g.id] >= g.at)) gone[g.id] = g.at || 0; });
    const all = new Map();
    [...jparse(a, []), ...jparse(b, [])].forEach((e) => {
      const id = e && idOf(e);
      if (id == null || (gone[id] != null && gone[id] >= whenOf(e))) return;
      const was = all.get(String(id));
      if (!was || whenOf(e) > whenOf(was)) all.set(String(id), e);
    });
    let list = [...all.values()];
    if (sorted) list.sort((x, y) => whenOf(y) - whenOf(x) || (String(idOf(x)) < String(idOf(y)) ? -1 : 1));
    if (past && list.length > max) { const out2 = new Set(list.filter(past).sort((x, y) => (x.date < y.date ? -1 : 1)).slice(0, list.length - max)); list = list.filter((e) => !out2.has(e)); }
    list = list.slice(0, max);
    return list.length ? JSON.stringify(list) : null;
  };
  const MERGE = {
    // Your own packing items and the ones you leave out (cabin-trip.js): both devices' kept, so signing in never drops one.
    tripPack: (a, b) => {
      const x = jparse(a, null) || {}, y = jparse(b, null) || {};
      if (!a && !b) return null;
      const own = [], seen = new Set();
      [...(x.own || []), ...(y.own || [])].forEach((o) => { const k = o && String(o.label || "").toLowerCase(); if (k && !seen.has(k)) { seen.add(k); own.push(o); } });
      return JSON.stringify({ own, hide: [...new Set([...(x.hide || []), ...(y.hide || [])])] });
    },
    bikePack: (a, b) => {   // the same for bike trips (bike-trip.js)
      const x = jparse(a, null) || {}, y = jparse(b, null) || {};
      if (!a && !b) return null;
      const own = [], seen = new Set();
      [...(x.own || []), ...(y.own || [])].forEach((o) => { const k = o && String(o.label || "").toLowerCase(); if (k && !seen.has(k)) { seen.add(k); own.push(o); } });
      return JSON.stringify({ own, hide: [...new Set([...(x.hide || []), ...(y.hide || [])])] });
    },
    motoPack: (a, b) => {   // the same for moto trips (moto-trip.js)
      const x = jparse(a, null) || {}, y = jparse(b, null) || {};
      if (!a && !b) return null;
      const own = [], seen = new Set();
      [...(x.own || []), ...(y.own || [])].forEach((o) => { const k = o && String(o.label || "").toLowerCase(); if (k && !seen.has(k)) { seen.add(k); own.push(o); } });
      return JSON.stringify({ own, hide: [...new Set([...(x.hide || []), ...(y.hide || [])])] });
    },
    fishingPack: (a, b) => {   // the same for fishing trips (fishing-trip.js)
      const x = jparse(a, null) || {}, y = jparse(b, null) || {};
      if (!a && !b) return null;
      const own = [], seen = new Set();
      [...(x.own || []), ...(y.own || [])].forEach((o) => { const k = o && String(o.label || "").toLowerCase(); if (k && !seen.has(k)) { seen.add(k); own.push(o); } });
      return JSON.stringify({ own, hide: [...new Set([...(x.hide || []), ...(y.hide || [])])] });
    },
    huntPack: (a, b) => {   // the same for hunting trips (hunting-trip.js)
      const x = jparse(a, null) || {}, y = jparse(b, null) || {};
      if (!a && !b) return null;
      const own = [], seen = new Set();
      [...(x.own || []), ...(y.own || [])].forEach((o) => { const k = o && String(o.label || "").toLowerCase(); if (k && !seen.has(k)) { seen.add(k); own.push(o); } });
      return JSON.stringify({ own, hide: [...new Set([...(x.hide || []), ...(y.hide || [])])] });
    },
    hikePack: (a, b) => {   // the same for hike trips (hike-trip.js)
      const x = jparse(a, null) || {}, y = jparse(b, null) || {};
      if (!a && !b) return null;
      const own = [], seen = new Set();
      [...(x.own || []), ...(y.own || [])].forEach((o) => { const k = o && String(o.label || "").toLowerCase(); if (k && !seen.has(k)) { seen.add(k); own.push(o); } });
      return JSON.stringify({ own, hide: [...new Set([...(x.hide || []), ...(y.hide || [])])] });
    },
    listGone: (a, b) => {
      const all = {};
      [...jparse(a, []), ...jparse(b, [])].forEach((g) => { const id = g && g.k && g.id != null && g.k + "\n" + g.id; if (id && !(all[id] && all[id].at >= g.at)) all[id] = g; });
      const list = Object.values(all).sort((x, y) => y.at - x.at || (x.k + x.id < y.k + y.id ? -1 : 1)).slice(0, 300);
      return list.length ? JSON.stringify(list) : null;
    },
    skiTrips: listMerge("skiTrips", (t) => t.id, (t) => t.ed || t.at || 0, true, 40, tripPast),         // cabin trips (cabin-trip.js)
    hikeTrips: listMerge("hikeTrips", (t) => t.id, (t) => t.ed || t.at || 0, true, 40, tripPast),       // hike trips (hike-trip.js)
    motoTrips: listMerge("motoTrips", (t) => t.id, (t) => t.ed || t.at || 0, true, 40, tripPast),       // moto trips (moto-trip.js)
    fishingTrips: listMerge("fishingTrips", (t) => t.id, (t) => t.ed || t.at || 0, true, 40, tripPast), // fishing trips (fishing-trip.js)
    huntTrips: listMerge("huntTrips", (t) => t.id, (t) => t.ed || t.at || 0, true, 40, tripPast),       // hunting trips (hunting-trip.js)
    bikeTrips: listMerge("bikeTrips", (t) => t.id, (t) => t.ed || t.at || 0, true, 40, tripPast),       // bike trips (bike-trip.js)
    skiTours: listMerge("skiTours", (t) => t.id, (t) => t.ed || t.at || 0, true, 50),         // Skiing: planned tours saved (winter.js)
    skiWatch: listMerge("skiWatch", (w) => w.k, (w) => w.at || 0, true, 40),                 // 🔔 Watch this tour (winter.js)
    motoRoutes: listMerge("motoRoutes", (r) => r.id, (r) => r.ed || r.at || 0, true, 40),   // Adventure moto saved routes
    motoBikes: listMerge("motoBikes", (k) => k.id, (k) => k.ed || 0, false, 20),            // Adventure moto: my bikes
    hikeSaved: listMerge("hikeSaved", (h) => h.id, (h) => h.at || 0, true, 200),            // Hiking: saved hikes (hike.js)
    hikePlans: listMerge("hikePlans", (h) => h.id, (h) => h.at || 0, true, 100),            // Hiking: planned hikes (hike.js)
    // What's new (whats-new.js): the newest change seen on any device, so a line read on the phone isn't shown again on the computer.
    newsSeen: (a, b) => {
      const x = jparse(a, null), y = jparse(b, null);
      if (!x || !y) return a || b || null;
      return x.date > y.date || (x.date === y.date && x.n >= y.n) ? a : b;
    },
    // Strava activities deleted from My rides on any device (ride.html, strava.js): every device's, never only the newest
    // list (MTB bug hunt 2026-12-15, H5).
    stravaGone: (a, b) => {
      const all = [...new Set([...jparse(a, []), ...jparse(b, [])].map(String))].slice(0, 2000);
      return all.length ? JSON.stringify(all) : null;
    },
    // Rides kept back from "Help improve Trail Finder" (share.js): { ride id: [when, 1 or 2 kept back | 0 shared again] }.
    // Every device's, the newest answer per ride: kept on one device only, a ride kept back was shared again after
    // signing out and in, or from another phone (MTB bug hunt pass 5, 2026-12-18, D1). At the same time, kept back wins
    // over shared, and "its shared copy is deleted" (1) over "not deleted yet" (2).
    shareKeep: (a, b) => {
      const x = jparse(a, null) || {}, y = jparse(b, null) || {}, all = {};
      const ok = (v) => Array.isArray(v) && v.length === 2 && v[0] > 0 && [0, 1, 2].includes(v[1]);
      const newer = (p, q) => q[0] > p[0] || (q[0] === p[0] && (p[1] === 0 ? q[1] > 0 : q[1] > 0 && q[1] < p[1]));
      [x, y].forEach((o) => { if (o && typeof o === "object") for (const id in o) if (ok(o[id]) && (!all[id] || newer(all[id], o[id]))) all[id] = o[id]; });
      const out = {};
      Object.keys(all).sort((p, q) => all[q][0] - all[p][0] || (p < q ? -1 : 1)).slice(0, 2000).forEach((id) => { out[id] = all[id]; });
      return Object.keys(out).length ? JSON.stringify(out) : null;
    },
    planGone: (a, b) => {
      const all = {};
      [...jparse(a, []), ...jparse(b, [])].forEach((g) => { if (g && g.id && !(all[g.id] >= g.at)) all[g.id] = g.at || 0; });
      const list = Object.entries(all).map(([id, at]) => ({ id, at })).sort((x, y) => y.at - x.at || (x.id < y.id ? -1 : 1)).slice(0, 300);
      return list.length ? JSON.stringify(list) : null;
    },
    planSaved: (a, b, out) => {
      const gone = new Set(jparse(out.planGone, []).map((g) => g.id)), all = {};
      const when = (e) => e.ed || Date.parse(e.at) || 0;
      [...jparse(a, []), ...jparse(b, [])].forEach((e) => { if (e && e.id && !gone.has(e.id) && (!all[e.id] || when(e) > when(all[e.id]))) all[e.id] = e; });
      const list = Object.values(all).sort((x, y) => (Date.parse(y.at) || 0) - (Date.parse(x.at) || 0) || (x.id < y.id ? -1 : 1));
      return list.length ? JSON.stringify(list) : null;
    },
  };
  function localSettings() {
    const data = {};
    SETTINGS.forEach((k) => { const v = lsGet("tf:" + k); if (v != null) data[k] = v; });
    return data;
  }
  const keyAts = () => jparse(lsGet(KEYAT), null);
  // First run with per-key stamps: this device's settings count as changed when it last changed anything.
  if (!keyAts()) { const at = +(lsGet(STAMP) || 0), o = {}; Object.keys(localSettings()).forEach((k) => { o[k] = at; }); lsSet(KEYAT, JSON.stringify(o)); }
  let snap = localSettings(), pushTimer = null, lastSync = 0;
  // The app never loads itself again while the map is in use (alex 2026-12-29, two recordings: signing in restarted the app
  // twice, and 20 s after opening it restarted twice in the middle of 3D). The account's settings and the friend check
  // (friends.js) each used to reload the page whenever they answered.
  // - Lists and alerts (folders, trips, routes...) are read from the device each time: in place at once.
  // - How the map looks (HOLD) is read once, as the page opens: a newer choice from another device waits (NEXT), and
  //   i18n.js puts it in place at the next opening, before the page reads it. Written now, the open page would save its
  //   older copy over it.
  // - Just signed in as a friend (the map itself is another one): one load, under a "Loading your account" cover that waits
  //   for that answer, under 2 s. Later than that, it shows at the next opening.
  const RELOADS = document.documentElement.dataset.accountReload === "settings", NEXT = "tf:settingsNext";
  const HOLD = new Set([...PREFS].filter((k) => k !== "newsSeen"));
  function justSignedIn() {
    // Signed in on a page over the map, or in another tab: that page stays as it is (the friend's map: next opening).
    if (!RELOADS || document.querySelector(".acct-cover") || document.querySelector("#pageOver") || document.visibilityState !== "visible") return;
    const el = document.createElement("div");
    el.className = "acct-cover"; el.setAttribute("role", "status"); el.textContent = "Loading your account…";
    document.body.appendChild(el);
    const was = lsGet("tf-friend");
    // friends.js asks once it hears tf:account, or once it has loaded (a sign-in link can be quicker than that file).
    const asked = async () => {
      for (let i = 0; i < 19; i++) { await new Promise((ok) => setTimeout(ok, i ? 100 : 0)); const p = window.tfFriends && window.tfFriends.asked && window.tfFriends.asked(); if (p) return p; }
    };
    Promise.race([asked(), new Promise((ok) => setTimeout(ok, 1900))]).then(() => {
      if (api.signingOut || lsGet("tf-friend") === was) { el.remove(); return; }
      (window.tfReload || (() => location.reload()))();
      setTimeout(() => el.remove(), 10000);   // a load that never came (cancelled): never left covered
    });
  }
  window.addEventListener("tf:setting", () => {
    const now = Date.now(), cur = localSettings(), at = keyAts() || {};
    SETTINGS.forEach((k) => { if (cur[k] !== snap[k]) at[k] = now; });
    nudgeCheck(snap, cur);
    snap = cur;
    lsSet(KEYAT, JSON.stringify(at)); lsSet(STAMP, String(now));
    if (!api.user) return;
    clearTimeout(pushTimer); pushTimer = setTimeout(api.sync, 1500);
  });
  // ---------- a gentle "Sign in" nudge (alex 2026-11-04: encourage accounts, never require one) ----------
  // When someone who isn't signed in saves something (a route, tour, cabin trip, hike, trail on a list) or turns an
  // alert on, a small card says it's only on this phone and offers Sign in. "Not now" keeps it quiet for 3 weeks, and
  // after 3 "Not now"s it never shows again. At most once a day. Kept in tf:signNudge (this device only, not synced).
  const arr = (v) => { const x = jparse(v, null); return Array.isArray(x) ? x : []; };
  const on = (v) => { const x = jparse(v, null); return x && x !== "0" ? 1 : 0; };
  const NUDGE = {   // what each saved list counts, and what the card calls it
    planSaved: [(v) => arr(v).length, "this route"],
    motoRoutes: [(v) => arr(v).length, "this route"],
    skiTrips: [(v) => arr(v).length, "this cabin trip"],
    hikeTrips: [(v) => arr(v).length, "this hike trip"],
    motoTrips: [(v) => arr(v).length, "this moto trip"],
    fishingTrips: [(v) => arr(v).length, "this fishing trip"],
    huntTrips: [(v) => arr(v).length, "this hunting trip"],
    bikeTrips: [(v) => arr(v).length, "this bike trip"],
    skiTours: [(v) => arr(v).length, "this tour"],
    hikeSaved: [(v) => arr(v).length, "this hike"],
    hikePlans: [(v) => arr(v).length, "this hike"],
    folders: [(v) => arr(v).reduce((n, f) => n + ((f && f.trails && f.trails.length) || 0), 0), "your trail lists"],
    myFinds: [(v) => arr(v).length, "your finds"],
    skiWatch: [(v) => arr(v).length, "your alerts"],
    notifyNew: [on, "your alerts"],
    avyAlert: [on, "your alerts"],
    fishAlert: [on, "your alerts"],
    // Third: "nothing the person saved changed". The alarms' place now follows the picked spot (hunting.js keepAlarmPlace),
    // which is not a save: tapping a spot within 4 s of any Save button put "Keep your alerts" over the map's buttons.
    huntAlarms: [(v) => { const x = jparse(v, null); return x && x.on ? Object.values(x.on).filter(Boolean).length : 0; }, "your alerts",
      (a, b) => { const on = (v) => { const o = (jparse(v, null) || {}).on || {}; return Object.keys(o).filter((k) => o[k]).sort().join(); }; return on(a) === on(b); }],
  };
  const NUDGE_KEY = "tf:signNudge", DAY = 864e5;
  // Only right after a tap on a Save button (alex 2026-11-11: "i want it to pop just if a user that is not already
  // signed in clicks on save"): never when something is kept by itself (a cabin trip as you plan it, a tour on ✓ Done)
  // or when an alert is turned on.
  let saveTap = 0;
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("button, [role=button], a");
    if (b && /\b(save|saved)\b|enregistr|sauvegard/i.test(b.textContent || b.getAttribute("aria-label") || "")) saveTap = Date.now();
  }, true);
  function nudgeCheck(prev, cur) {
    if (api.user || api.savedSession) return;
    if (Date.now() - saveTap > 4000) return;
    let what = "";
    for (const k in NUDGE) {
      if (cur[k] === prev[k]) continue;
      const [count, name, same] = NUDGE[k];
      try { if (same && same(prev[k], cur[k])) continue; } catch {}
      try { if (count(cur[k]) >= count(prev[k])) { what = name; break; } } catch {}   // added or saved again (a trip saved offline)
    }
    if (!what) return;
    const st = jparse(lsGet(NUDGE_KEY), null) || {}, now = Date.now();
    if ((st.no || 0) >= 3 || now < (st.quiet || 0) || now - (st.shown || 0) < DAY) return;
    st.shown = now; lsSet(NUDGE_KEY, JSON.stringify(st));
    setTimeout(() => showNudge(what), 2200);   // after the page's own "Saved" toast
  }
  function showNudge(what) {
    if (api.user || document.querySelector(".acct-nudge")) return;
    const el = document.createElement("div");
    el.className = "acct-nudge"; el.setAttribute("role", "status");
    const isAlert = what === "your alerts";
    el.innerHTML = `<p><strong></strong><span></span></p><div class="acct-row"><button type="button" data-n="no">Not now</button><button type="button" class="go" data-n="in">Sign in</button></div>`;
    el.querySelector("strong").textContent = isAlert ? "Keep your alerts" : "Saved on this phone only";
    el.querySelector("span").textContent = isAlert
      ? "Sign in so your alerts follow you to a new phone. Free, and the app works the same without it."
      : `Sign in to have ${what} on all your devices, and keep it if you lose your phone. Free, and the app works the same without it.`;   // whole sentences in scripts/i18n/fr-8.txt
    const close = () => { el.classList.remove("on"); setTimeout(() => el.remove(), 250); };
    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-n]"); if (!b) return;
      if (b.dataset.n === "no") {
        const st = jparse(lsGet(NUDGE_KEY), null) || {};
        st.no = (st.no || 0) + 1; st.quiet = Date.now() + 21 * DAY; lsSet(NUDGE_KEY, JSON.stringify(st));
      } else openBox();
      close();
    });
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add("on"));
    setTimeout(() => { if (el.isConnected) close(); }, 20000);   // ignored: gone, and back at the next save tomorrow
  }
  window.addEventListener("tf:account", (e) => { if (e.detail) document.querySelectorAll(".acct-nudge").forEach((n) => n.remove()); });

  let syncing = null;
  // api.syncState: { at (ms, last good sync), error (text, last sync failed), routes (saved routes on the account) },
  // shown by 📂 Saved so a rider can see whether the account answered. A sync that hangs (a phone waking up) gives up
  // after 20 s, so the next one can run.
  api.syncState = { at: 0, error: "", routes: null };
  const syncSay = (o) => { Object.assign(api.syncState, o); window.dispatchEvent(new CustomEvent("tf:sync-state", { detail: api.syncState })); };
  let again = false;   // a change made while a sync was running goes up in one more sync right after
  api.sync = () => { if (syncing) { again = true; return syncing; } return runSync(); };
  const runSync = () => (syncing = Promise.race([doSync(), new Promise((_, no) => setTimeout(() => no(new Error("your account didn't answer")), 20000))])
    .catch((e) => { console.warn("Couldn't sync settings:", e); syncSay({ error: (e && e.message) || String(e) }); return false; })
    .finally(() => { syncing = null; if (again) { again = false; setTimeout(api.sync, 500); } }));
  async function doSync() {
    if (!api.user || !api.client || api.signingOut) return false;
    lastSync = Date.now();
    const { data: row, error } = await api.client.from("settings").select("data, updated_at").eq("user_id", api.user.id).order("updated_at", { ascending: false }).limit(1).maybeSingle();
    if (error) { console.warn("Couldn't load settings:", error.message); syncSay({ error: error.message }); return false; }
    if (!api.user || api.signingOut) return false;   // signed out meanwhile
    const next = jparse(lsGet(NEXT), null) || {}, hold = RELOADS || window.tfFramed;   // the map page is open (a page over it: page-over.js)
    const local = localSettings(), lat = keyAts() || {}, rdata = (row && row.data) || {}, rat = rdata._at || null;
    const rAll = row ? Date.parse(row.updated_at) || 0 : 0;   // rows saved before per-key stamps: all keys at the row's time
    const out = {}, outAt = {}, keepAt = {}, changed = [];
    let push = !row;
    SETTINGS.forEach((k) => {
      const lv = local[k] == null ? null : local[k], rv = rdata[k] == null ? null : String(rdata[k]);
      const la = lat[k] || 0, ra = rat ? rat[k] || 0 : rv != null ? rAll : 0;
      const v = MERGE[k] ? MERGE[k](lv, rv, out) : ra > la ? rv : lv;
      const wait = v !== lv && hold && HOLD.has(k);
      if (wait) next[k] = { v, was: lv, at: Math.max(la, ra) }; else delete next[k];
      if (v !== lv && !wait) { lsSet("tf:" + k, v); changed.push(k); }
      if (v !== rv || (rat && (rat[k] || 0) !== Math.max(la, ra))) push = true;
      if (v != null) out[k] = v;
      if (Math.max(la, ra)) outAt[k] = Math.max(la, ra);
      if (wait ? la : outAt[k]) keepAt[k] = wait ? la : outAt[k];   // this device still has its own copy till the next opening
    });
    if (!rat && row) push = true;
    lsSet(KEYAT, JSON.stringify(keepAt));
    lsSet(NEXT, Object.keys(next).length ? JSON.stringify(next) : null);
    snap = localSettings();
    let saveErr = "";
    if (push) {
      const { error: e2 } = await api.client.from("settings").upsert({ user_id: api.user.id, data: { ...out, _at: outAt }, updated_at: new Date().toISOString() });
      if (e2) { console.warn("Couldn't save settings:", e2.message); saveErr = e2.message; }
    }
    if (changed.length) {
      window.dispatchEvent(new CustomEvent("tf:settings-synced", { detail: changed }));
      // On a page over the map (page-over.js): the map page shows them too.
      if (window.tfFramed) try { parent.dispatchEvent(new parent.CustomEvent("tf:settings-synced", { detail: changed.slice() })); } catch {}
    }
    if (saveErr) { syncSay({ error: saveErr }); return false; }
    syncSay({ at: Date.now(), error: "", routes: jparse(out.planSaved, []).length });
    return true;
  }
  // Coming back to the app (phones keep it open for days): pick up what other devices changed.
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && api.user && Date.now() - lastSync > 15000) api.sync(); });
})();
