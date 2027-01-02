// Live location: Stop sharing takes the dot off for good, also on a weak signal (found by reading the code, 2027-01-02).
// A position still on its way when Stop sharing was tapped could reach the server after the stop and put the dot back:
// friends saw it for up to 2 hours while the phone said sharing had stopped. The server here is played by the test, one
// row per share like supabase/live-share.sql (live_put writes it, live_stop takes it off); nothing leaves the machine.
// Called by scripts/phone-test.mjs with its own helpers: liveStopCheck({ phone, step, SITE, wait, PHONE }).
function onPhone({ engine }) {
  window.Capacitor = engine ? { isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}, isPluginAvailable: () => false, registerPlugin: () => new Proxy({}, { get: () => async () => ({}) }), addListener() {},
    PluginHeaders: [{ name: "TrailGps", methods: [{ name: "live" }] }], nativePromise: async (p, m, a) => { if (m === "live") window.__live = a; return {}; } } : undefined;
  const fix = { coords: { latitude: 50.1, longitude: -122.95, accuracy: 8, speed: null }, timestamp: Date.now() };
  navigator.geolocation.getCurrentPosition = (ok) => setTimeout(() => ok({ ...fix, timestamp: Date.now() }), 20);
  navigator.geolocation.watchPosition = () => 1; navigator.geolocation.clearWatch = () => {};
  navigator.getBattery = () => (window.__slowBattery ? new Promise((r) => { window.__battery = () => r({ level: 0.5 }); }) : Promise.resolve({ level: 0.5 }));
  // (Hiking: no 3D to draw, so the steps stay quick on a slow machine)
  try { localStorage.setItem("tf:sport", '"hike"'); localStorage.setItem("tf:lang", "en"); localStorage.setItem("tf:appUpdateSeen", "99999:" + Date.now()); localStorage.setItem("tf:termsOk", JSON.stringify({ v: 99, at: Date.now() })); } catch {}
}
export async function liveStopCheck(h) {
  const { phone, step, SITE, wait, PHONE } = h;
  const rows = new Map(), log = [];
  let hang = 0;   // stops the server never answers, as on a stalled signal
  let hold = null, lose = false;   // hold: positions wait here, as on a weak signal; lose: the phone never gets the answer
  const put = (b) => { rows.set(b.p_secret, b); log.push("put"); }, off = (b) => { rows.delete(b.p_secret); log.push("stop"); };
  const p = await phone(PHONE), { page } = p;
  const until = async (ok, ms, why) => { for (const t = Date.now(); Date.now() - t < ms; await wait(50)) if (await ok()) return; throw new Error(why); };
  const start = async () => {
    await page.evaluate(() => window.tfLive.open());
    await page.locator("dialog.live [data-a=start]").first().click({ timeout: 8000 });
  };
  const stop = () => page.locator("dialog.live [data-a=stop]").click({ timeout: 8000 });
  const sport = (s) => page.evaluate((v) => { const el = document.getElementById("sport"); el.value = v; el.dispatchEvent(new Event("change")); }, s);
  const load = async (engine) => {
    await p.ctx.addInitScript(onPhone, { engine });
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForFunction(() => window.tfLive, null, { timeout: 30_000 });
  };
  try {
    await p.ctx.route(/\/rest\/v1\/rpc\/live_/, async (r) => {
      const f = r.request().url().split("/").pop(), b = JSON.parse(r.request().postData() || "{}");
      const ok = (x) => r.fulfill({ contentType: "application/json", body: JSON.stringify(x) }).catch(() => {});
      if (f === "live_get") return ok([]);
      if (f === "live_stop") { if (hang) { hang--; log.push("hung"); return; } off(b); return r.fulfill({ status: 204 }).catch(() => {}); }
      if (lose) { await r.abort("connectionreset").catch(() => {}); hold.push(() => put(b)); return; }   // sent, and lost on the way back
      if (hold) await new Promise((go) => hold.push(go));
      put(b); return ok(true);
    });
    await step(p, "cards", "Live location: a position on its way when Stop sharing is tapped doesn't put the dot back", async () => {
      await page.clock.install(); await page.clock.resume();
      await load(false);
      hold = []; await start();
      await until(() => hold.length, 8000, "no position was sent");
      await stop();
      await until(() => log.includes("stop"), 3000, "Stop sharing waited for the weak signal: the stop must go at once");
      hold.shift()(); hold = null;   // the late position arrives now
      await until(() => log.includes("put"), 3000, "the late position never arrived");
      await until(() => !rows.size, 4000, "the late position put the dot back after Stop sharing: friends still see it");
    }, 200);
    await step(p, "cards", "Live location: a position lost on the way back, then read by the server after the stop, doesn't stay", async () => {
      await page.clock.fastForward(70_000); await wait(400);
      log.length = 0; hold = []; lose = true; await start();
      await until(() => hold.length, 8000, "no position was sent");
      await stop(); await until(() => log.includes("stop"), 3000, "no stop was sent");
      await wait(300); hold.forEach((go) => go()); hold = null; lose = false;
      if (!rows.size) throw new Error("the test's late position didn't arrive");
      await page.clock.fastForward(65_000);
      await until(() => !rows.size, 4000, "65 s after Stop sharing the dot is still there");
      const n = log.length; await page.clock.fastForward(120_000); await wait(400);
      if (log.length !== n) throw new Error("the stop is still being sent over and over");
    }, 200);
    await step(p, "cards", "Live location: a stop that hangs on a weak signal is given up and sent again", async () => {
      log.length = 0; hang = 1; await start(); await until(() => log.includes("put"), 8000, "no position was sent");
      await stop(); await until(() => log.includes("hung"), 3000, "no stop was sent");
      await page.clock.fastForward(16_000); await wait(300); await page.clock.fastForward(16_000);
      await until(() => !rows.size, 4000, "half a minute after Stop sharing, the first stop still keeps the next one waiting");
      // ...and an older share's hanging stop keeps no new one waiting: this share is stopped twice (now, and a minute after).
      await page.clock.fastForward(70_000); await wait(300);
      log.length = 0; await start(); await until(() => log.includes("put"), 8000, "no position was sent");
      await stop(); await until(() => !rows.size, 3000, "the share didn't stop");
      await start(); await until(() => rows.size, 8000, "no position was sent by the second share");
      hang = 1; log.length = 0; await page.clock.fastForward(61_000); await until(() => log.includes("hung"), 4000, "the first share's second stop never went");
      await stop(); await until(() => !rows.size, 3000, "the older share's hanging stop keeps the new Stop sharing waiting");
      hang = 0; await page.clock.fastForward(16_000); await wait(200); await page.clock.fastForward(70_000); await wait(300);
    }, 200);
    await step(p, "moto", "Live location: Stop sharing tapped while the battery level is read sends nothing after", async () => {
      await sport("moto"); await page.waitForFunction(() => document.body.classList.contains("sport-moto")); await page.evaluate(() => { window.__slowBattery = true; });
      await page.clock.fastForward(70_000);
      log.length = 0; await start();
      await page.waitForFunction(() => window.__battery, null, { timeout: 8000 });
      await stop(); await page.evaluate(() => { window.__slowBattery = false; window.__battery(); }); await wait(600);
      if (log.includes("put")) throw new Error("a position was sent after Stop sharing");
      log.length = 0; await start(); await until(() => log.includes("put"), 8000, "sharing again after that stop sends nothing");
      await stop(); await until(() => !rows.size, 4000, "the second share didn't stop");
    }, 200);
    await step(p, "cards", "Live location in the app: a position the phone's own GPS had on its way doesn't stay, also when the app is closed right after", async () => {
      await load(true);
      log.length = 0; await start(); await until(() => log.includes("put"), 8000, "no position was sent");
      const mine = await page.evaluate(() => window.__live); if (!mine || !mine.secret) throw new Error("the phone's own GPS wasn't asked to share");
      await stop(); await until(() => !rows.size, 4000, "the share didn't stop");
      await page.goto("about:blank");
      put({ p_grp: mine.grp, p_id: mine.id, p_secret: mine.secret });   // from the phone's engine, whose request can't be called back
      await load(true); await wait(300); await page.clock.fastForward(65_000);
      await until(() => !rows.size, 6000, "opened again, the app didn't take the dot off");
    }, 200);
  } finally { await p.ctx.close(); }
}
