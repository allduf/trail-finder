// The app never loads itself again while the map is in use, and signing in loads it again once at most (alex 2026-12-29,
// iPhone app: "the code worked to sign in but when it loaded and resarted 2 time before fully loaded", then a recording of
// two restarts in the middle of 3D, 20 s after opening). The account's settings and the question "is this a friend?" each
// reloaded the page whenever they answered. Called by scripts/phone-test.mjs with its own helpers. The account is a
// stand-in answered here (settings unlike this phone's, and a friend): nothing is sent.
const TOKEN = "sb-fohdmserpbkurcvcrbbb-auth-token";   // where the sign-in library keeps a sign-in (account.js)
const NOW = () => Math.floor(Date.now() / 1000);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const USER = { id: "00000000-0000-4000-8000-000000000001", aud: "authenticated", role: "authenticated", email: "probe@example.com", app_metadata: {}, user_metadata: {}, identities: [], created_at: "2026-10-01T00:00:00Z" };
const session = () => ({ access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: USER.id, role: "authenticated", exp: NOW() + 3600 })}.c3RhbmQtaW4`, token_type: "bearer", expires_in: 3600, expires_at: NOW() + 3600, refresh_token: "stand-in", user: USER });
// ms before each answer; fails: that question's first answer is an error. opened: signed in from before.
const CASES = [
  { name: "Signing in loads the app again once (the friend check answers last)", friend: 500, settings: 100, mark: true },
  { name: "Signing in loads the app again once (the settings answer last)", friend: 50, settings: 900, saved: true, desk: true },
  { name: "Signing in loads the app again once (the friend check fails first)", friend: 100, settings: 400, fails: "friend" },
  { name: "Signing in loads the app again once (the settings fail first)", friend: 100, settings: 300, fails: "settings" },
  { name: "The app opened signed in never loads itself again while in use", friend: 700, settings: 400, opened: true, desk: true },
];

export async function signInOnceCheck({ phone, step, SITE, wait, opts, desk }) {
  // A copy of each case: the phone and the computer run in one go (PART=all) must not share what happened in it (c.gone).
  await Promise.all(CASES.filter((c) => c.desk || !desk).map((c) => ({ ...c })).map(async (c) => {
    const p = await phone(opts), { page } = p, asked = { friend: 0, settings: 0 }, loads = [];
    const FOLDERS = JSON.stringify([{ id: "want", name: "Want to ride", trails: [] }, { id: "f1", name: "Stand-in folder", trails: [] }]);
    let row = { data: { nearKm: "25", folders: FOLDERS, _at: { nearKm: Date.now() - 864e5, folders: Date.now() - 864e5 } }, updated_at: new Date(Date.now() - 864e5).toISOString() };
    page.on("request", (r) => { if (r.isNavigationRequest() && r.frame() === page.mainFrame()) loads.push(Date.now()); });
    await page.route("https://challenges.cloudflare.com/**", (r) => r.abort());
    await page.route(/supabase\.co\//, async (r) => {
      const q = r.request(), path = new URL(q.url()).pathname, cors = { "access-control-allow-origin": "*", "access-control-allow-methods": "*", "access-control-allow-headers": q.headers()["access-control-request-headers"] || "*" };
      const say = (body, status = 200) => r.fulfill({ status, headers: cors, contentType: "application/json", body: JSON.stringify(body) }).catch(() => {});   // the page may be gone
      const failed = (what) => c.fails === what && !asked[what]++;
      if (q.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors }).catch(() => {});
      if (/\/auth\/v1\/(verify|token)/.test(path)) return say(session());
      if (/\/auth\/v1\/user/.test(path)) return say(USER);
      if (/\/rpc\/tf_is_admin$/.test(path)) return say(false);
      if (/\/rpc\/tf_is_friend$/.test(path)) {
        c.asking = (c.asking || 0) + 1;   // an answer on its way
        await wait(c.friend);
        await (failed("friend") ? say({ message: "stand-in" }, 500) : say(!c.gone));
        c.asking--; return;
      }
      if (/\/rest\/v1\/settings$/.test(path)) {
        if (q.method() !== "GET") { const b = JSON.parse(q.postData() || "{}"); row = { data: b.data, updated_at: b.updated_at }; return say(null, 201); }
        await wait(c.settings);
        return failed("settings") ? say({ message: "stand-in" }, 500) : say([row]);
      }
      return say([]);
    });
    const has = () => page.evaluate(() => ({ folders: /Stand-in folder/.test(localStorage.getItem("tf:folders") || ""), near: localStorage.getItem("tf:nearKm"), friendMap: !document.documentElement.classList.contains("tf-pub") }));
    const synced = () => page.waitForFunction(() => window.tfAccount && window.tfAccount.user && window.tfAccount.syncState && window.tfAccount.syncState.at && localStorage.getItem("tf-friend") === "1", null, { timeout: 45_000 })
      // What it waited for, in words: "Timeout 45000ms" alone didn't say (PR 1609, 2027-01-02).
      .catch(async () => { const A = await page.evaluate(() => { const A = window.tfAccount || {}, S = A.syncState || {}; return [A.user ? "signed in" : "not signed in", S.at ? "settings in" : `settings not in${S.error ? ` (${S.error})` : ""}`, localStorage.getItem("tf-friend") === "1" ? "a friend" : "not a friend"].join(", "); }); throw new Error(`45 s after signing in: ${A}; loaded again ${loads.length} time(s)`); });
    let gone = null, late = false;   // the cover went with no load; and it had waited its full time for the friend check
    await step(p, "signin", c.name, async () => {
      if (c.opened) await p.ctx.addInitScript(([k, v]) => { try { if (!localStorage.getItem(k)) localStorage.setItem(k, v); } catch {} }, [TOKEN, JSON.stringify(session())]);
      await page.goto(SITE + "index.html", { waitUntil: c.opened ? "domcontentloaded" : "load", timeout: 60_000 });
      if (!c.opened) {
        await page.waitForFunction(() => window.tfAccount && window.tfAccount.open && window.tfFriends, null, { timeout: 30_000 });
        await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 3000 }).catch(() => {});
        if (c.saved) await page.evaluate(() => window.tfAccount.sync());   // as the planner's Saved does, nobody signed in
        await page.evaluate(() => { window.signingIn = true; window.tfAccount.open(); });   // this page's own mark, gone once the next one is here
        // How long "Loading your account" was up, and whether the friend check had answered when it went.
        await page.evaluate(() => {
          let up = 0;
          new MutationObserver(() => {
            const on = !!document.querySelector(".acct-cover");
            if (on && !up) up = performance.now();
            else if (!on && up && !window.coverGone) window.coverGone = { ms: performance.now() - up, friend: localStorage.getItem("tf-friend") === "1" };
          }).observe(document.body, { childList: true });
        });
        await page.waitForSelector("#acctEmail", { state: "visible", timeout: 8000 });
        await page.fill("#acctEmail", USER.email);
        // The email itself isn't sent here: the box for its code is shown as after "Email me a code".
        await page.evaluate(() => { document.getElementById("acctCodeBox").hidden = false; });
        loads.length = 0;
        await page.fill("#acctCode", "12345678");   // all 8 numbers: it signs in by itself
        for (let i = 0; i < 60 && !loads.length; i++) await wait(250);
        // Asked twice on a slow phone, the friend check can answer after "Loading your account" is gone (2 s at most): then the
        // friend's map comes with the next opening, checked below.
        // Loading again is asked for, but on a slow computer the old page and its cover can stay a while (PR 1573, 2026-12-30).
        if (loads.length) await page.waitForFunction(() => !window.signingIn, null, { timeout: 45_000 });
        // On a slow machine the answer itself can take longer than the cover waits (PR 1595, 2027-01-01): also the next opening.
        // Only when the cover waited its full time and no answer was there: gone sooner, or with the answer in, is a fault.
        gone = loads.length ? null : await page.evaluate(() => window.coverGone || null);
        late = !!gone && gone.ms >= 1800 && !gone.friend;
        if (!loads.length && !late && c.fails !== "friend") throw new Error(`signed in, the app never loaded the friend's map (${gone ? `the cover went after ${Math.round(gone.ms)} ms, the friend check ${gone.friend ? "answered" : "not answered"}` : "the cover never went or never came"})`);
      }
      const want = c.opened ? loads.length : gone ? 0 : 1;   // the cover went with no load: none until the next opening
      await synced();
      await wait(1500);   // time for a restart that shouldn't come
      if (loads.length > want) throw new Error(c.opened || !want ? "the app loaded itself again while in use" : `the app loaded again ${loads.length} times after signing in (the second ${((loads[1] - loads[0]) / 1000).toFixed(1)} s after the first)`);
      const at = await has();
      if (!c.opened && !c.fails && !late && !at.friendMap) throw new Error("signed in as a friend, the app still shows the public map");
      // Lists come in place at once: held back, the next trail saved here would replace the account's folders.
      if (c.fails === "settings" && !at.folders) await page.evaluate(() => window.tfAccount.sync());
      if (!(await has()).folders) throw new Error("the account's folders aren't on this device");
      // The open page keeps its older look, or it would save that over the account's.
      if (c.opened && at.near === "25") throw new Error("the account's setting was put under the open page");
      if (await page.locator(".acct-cover").count()) throw new Error('"Loading your account" stayed up');
      // The next opening shows it all, and the account still has its own.
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.tfAccount, null, { timeout: 30_000 });
      const next = await has();
      if (next.near !== "25" || !next.friendMap) throw new Error(`opened again, the account isn't all here (setting ${next.near}, ${next.friendMap ? "friend's" : "public"} map)`);
      if (row.data.nearKm !== "25") throw new Error(`this device's older setting was saved over the account's (${row.data.nearKm})`);
      // Friend's access that ended by itself: the friend's map goes once the app is off screen, not before.
      if (c.opened) {
        await page.waitForFunction(() => window.tfFriends && window.tfRide && window.tfOver, null, { timeout: 30_000 });
        const n = loads.length;
        // The server says so too from here, and a "still a friend" already on its way lands first: just before the reload it
        // brought the map back (PR 1565, 2026-12-30; PR 1566, 2026-12-31, when only later answers said so).
        c.gone = true;
        for (let i = 0; i < 100 && c.asking > 0; i++) await wait(100);
        await wait(200);
        const ended = (hidden) => page.evaluate((h) => {
          localStorage.removeItem("tf-friend");
          Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
          document.dispatchEvent(new Event("visibilitychange"));
        }, hidden).catch(() => {});   // the page can go before it answers
        await ended(false); await wait(300);
        if (loads.length !== n) throw new Error("access that ended loaded the app again while in use");
        await ended(true);
        await page.waitForFunction(() => document.documentElement.classList.contains("tf-pub"), null, { timeout: 30_000 }).catch(() => { throw new Error("access ended, and the friend's map stayed after the app was off screen"); });
      }
    }, 300);
    // iPhones say nothing when a page that hasn't finished loading loads again, so the next one took it for a crash: a false
    // crash on the usage page, and the website's 3D map opened flat. The app's own reload takes the "on screen" marks off.
    if (!desk && c.mark) await step(p, "signin", "The app loading itself again isn't counted as a crash", async () => {
      await page.waitForLoadState("load", { timeout: 45_000 });
      await page.evaluate(() => {
        for (const k of ["tf:useAlive", "tf:3dOpen"]) localStorage.setItem(k, String(Date.now()));
        window.standInOld = true;   // this page's own, gone with it
        window.tfReload();
        sessionStorage.setItem("standIn", ["tf:useAlive", "tf:3dOpen"].filter((k) => localStorage.getItem(k)).join(", ") || "none");
      }).catch(() => {});   // the page can go before it answers
      await page.waitForLoadState("domcontentloaded", { timeout: 45_000 });
      const left = await page.waitForFunction(() => sessionStorage.getItem("standIn"), null, { timeout: 30_000 }).then((h) => h.jsonValue());
      // The new page is in before the checks after each step look at it (a page between two loads has no body: 2026-12-30).
      await page.waitForFunction(() => !window.standInOld && document.body && document.readyState === "complete", null, { timeout: 45_000 });
      if (left !== "none") throw new Error(`still marked as on screen when it loads itself again: ${left}`);
    }, 300);
    await p.ctx.close();
  }));
}
