// Signing in loads the app again once, not twice (alex 2026-12-29, iPhone app: "the code worked to sign in but when it
// loaded and resarted 2 time before fully loaded"). The account's settings reloaded the page, which cut off the question
// "is this a friend?"; the next page asked again and reloaded once more. Called by scripts/phone-test.mjs with its own
// helpers. The account is a stand-in answered here (settings unlike this phone's, and a friend): nothing is sent.
const NOW = () => Math.floor(Date.now() / 1000);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const TOKEN = "sb-fohdmserpbkurcvcrbbb-auth-token";   // where the sign-in library keeps a sign-in (account.js)
const USER = { id: "00000000-0000-4000-8000-000000000001", aud: "authenticated", role: "authenticated", email: "probe@example.com", app_metadata: {}, user_metadata: {}, identities: [], created_at: "2026-10-01T00:00:00Z" };
const session = () => ({ access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: USER.id, role: "authenticated", exp: NOW() + 3600 })}.c3RhbmQtaW4`, token_type: "bearer", expires_in: 3600, expires_at: NOW() + 3600, refresh_token: "stand-in", user: USER });

export async function signInOnceCheck({ phone, step, SITE, wait, opts, desk }) {
  // Which answer comes last: the friend check (as on alex's iPhone), or the settings (after the planner's Saved, which
  // syncs with nobody signed in). Then a weak signal, where the friend check takes longer than the app waits for it. Last,
  // a sign-in kept from before, with the friends file slower than the sign-in library (code review).
  const CASES = [["the friend check answers last", { friend: 700, settings: 100 }], ["the settings answer last", { friend: 50, settings: 900, saved: true }],
    ["a weak signal", { friend: 5000, settings: 100, late: true }], ["the friend check fails first", { friend: 100, settings: 400, friendFails: true, late: true }], ["the settings fail first", { friend: 100, settings: 300, settingsFail: true }],
    ["signed in from before", { friend: 700, settings: 400, before: true }]];
  await Promise.all((desk ? CASES.slice(0, 2) : CASES).map(async ([name, slow]) => {
    const p = await phone(opts), { page } = p;
    let row = { data: { nearKm: "25", _at: { nearKm: Date.now() - 864e5 } }, updated_at: new Date(Date.now() - 864e5).toISOString() };
    const loads = [];
    let asks = 0, reads = 0;
    page.on("request", (r) => { if (r.isNavigationRequest() && r.frame() === page.mainFrame()) loads.push(Date.now()); });
    await page.route("https://challenges.cloudflare.com/**", (r) => r.abort());
    await page.route(/supabase\.co\//, async (r) => {
      const q = r.request(), path = new URL(q.url()).pathname, cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
      const say = (body, status = 200) => r.fulfill({ status, headers: cors, contentType: "application/json", body: JSON.stringify(body) }).catch(() => {});   // the page may be gone
      if (q.method() === "OPTIONS") return r.fulfill({ status: 204, headers: { ...cors, "access-control-allow-headers": q.headers()["access-control-request-headers"] || "*" } }).catch(() => {});
      if (/\/auth\/v1\/(verify|token)/.test(path)) return say(session());
      if (/\/auth\/v1\/user/.test(path)) return say(USER);
      if (/\/rpc\/tf_is_(friend|admin)$/.test(path)) { await wait(slow.friend); if (slow.friendFails && /friend/.test(path) && !asks++) return say({ message: "stand-in" }, 500); return say(/friend/.test(path)); }
      if (/\/rest\/v1\/settings$/.test(path)) {
        if (q.method() !== "GET") { const b = JSON.parse(q.postData() || "{}"); row = { data: b.data, updated_at: b.updated_at }; return say(null, 201); }
        await wait(slow.settings);
        if (slow.settingsFail && !reads++) return say({ message: "stand-in" }, 500);
        return say([row]);
      }
      return say([]);
    });
    await step(p, "signin", `Signing in with the code loads the app again once (${name})`, async () => {
      if (slow.before) {
        await p.ctx.addInitScript(([k, v]) => { try { if (!localStorage.getItem(k)) localStorage.setItem(k, v); } catch {} }, [TOKEN, JSON.stringify(session())]);
        await page.route("**/friends.js*", async (r) => { await wait(300); await r.fallback(); });
        await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
        for (let i = 0; i < 80 && loads.length < 2; i++) await wait(250);
        loads.shift();   // the opening itself
        return once();
      }
      await page.goto(SITE + "index.html", { waitUntil: "load", timeout: 60_000 });
      await page.waitForFunction(() => window.tfAccount && window.tfAccount.open && window.tfFriends, null, { timeout: 30_000 });
      await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 3000 }).catch(() => {});
      if (slow.saved) await page.evaluate(() => window.tfAccount.sync());
      await page.evaluate(() => window.tfAccount.open());
      await page.waitForSelector("#acctEmail", { state: "visible", timeout: 8000 });
      await page.fill("#acctEmail", USER.email);
      // The email itself isn't sent here: the box for its code is shown as after "Email me a code".
      await page.evaluate(() => { document.getElementById("acctCodeBox").hidden = false; });
      await page.fill("#acctCode", "12345678");
      loads.length = 0;
      await page.click("#acctCodeGo");
      // The settings' first answer failed: nothing restarts till a later sync works (the app comes back to the screen).
      if (slow.settingsFail) { await wait(2000); if (loads.length) throw new Error("the app loaded again before the account's settings came"); await page.evaluate(() => window.tfAccount.sync()); }
      for (let i = 0; i < 60 && !loads.length; i++) await wait(250);
      return once();
    }, 300);
    async function once() {
      if (!loads.length) throw new Error("the app didn't load again with the account's settings (the test needs it to)");
      // Until the new page is up, signed in, and has asked the account both questions; then time for a second reload.
      await page.waitForFunction(() => window.tfAccount && window.tfAccount.user && window.tfAccount.syncState.at, null, { timeout: 45_000 });
      await wait(slow.friend * 2 + 1500);
      if (loads.length > 1) throw new Error(`the app loaded again ${loads.length} times after the code (the second ${((loads[1] - loads[0]) / 1000).toFixed(1)} s after the first)`);
      const kept = await page.evaluate(() => ({ near: localStorage.getItem("tf:nearKm"), friend: localStorage.getItem("tf-friend"), pub: document.documentElement.classList.contains("tf-pub") }));
      if (kept.near !== "25") throw new Error(`the account's settings aren't on this device (${kept.near})`);
      if (kept.friend !== "1" || (kept.pub && !slow.late)) throw new Error("signed in as a friend, the app still shows the public map");
      if (!slow.late) return;
      // Back in the app after a while: now the friend's map.
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await page.waitForFunction(() => !document.documentElement.classList.contains("tf-pub"), null, { timeout: 30_000 }).catch(() => { throw new Error("back in the app, a friend still sees the public map"); });
    }
    // iPhones say nothing when a page that hasn't finished loading loads again, so the next one took it for a crash: a false
    // crash on the usage page, and the website's 3D map opened flat. The app's own reload takes the "on screen" marks off.
    if (!desk && slow.friend === 700 && !slow.before) await step(p, "signin", "The app loading itself again isn't counted as a crash", async () => {
      const left = await page.evaluate(() => {
        for (const k of ["tf:useAlive", "tf:3dOpen"]) localStorage.setItem(k, String(Date.now()));
        window.tfReload();
        return ["tf:useAlive", "tf:3dOpen"].filter((k) => localStorage.getItem(k));
      });
      await page.waitForLoadState("load", { timeout: 45_000 });
      if (left.length) throw new Error(`still marked as on screen when it loads itself again: ${left.join(", ")}`);
    }, 300);
    await p.ctx.close();
  }));
}
