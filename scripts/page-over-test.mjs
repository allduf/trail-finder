// alex 2026-12-27, his iPhone's recording of Skiing > Saved > My tours > ‹ Map: "When I go back on the map it's like it
// restarted". My tours was a page of its own and ‹ Map loaded the whole app again: blank for 2 s, mountain biking's
// buttons first, Opened in Skiing again, and the map somewhere else. page-over.js now opens My rides, Help, Privacy, Terms and Credits over
// the map. These checks open them the way a person does and fail when the map page loads again (a mark left on it is gone) or
// when its place, sport or 3D isn't as it was. Used by phone-test.mjs at iPhone size, at computer size and as the Android app.

const T0 = Date.parse("2026-12-04T17:00:00Z");
// Two saved recordings, a ski tour and a bike ride.
async function putRides(page) {
  await page.evaluate((t0) => new Promise((ok, no) => {
    const pts = [];
    for (let i = 0; i < 60; i++) pts.push([50.10 + i * 0.0003, -122.90 + i * 0.0002, 1500 + i, t0 + i * 8000, 5]);
    const r = indexedDB.open("trail-finder-rides", 1);
    r.onupgradeneeded = () => { const db = r.result; db.createObjectStore("rides", { keyPath: "id" }); db.createObjectStore("photos", { keyPath: "id" }).createIndex("rideId", "rideId"); db.createObjectStore("current", { keyPath: "id" }); };
    r.onsuccess = () => {
      const tx = r.result.transaction("rides", "readwrite");
      for (const [sport, title] of [["ski", "Over test tour"], ["mtb", "Over test ride"]]) tx.objectStore("rides").put({ id: "ride-over-" + sport, start: t0, end: pts.at(-1)[3], points: pts, sport, title, saved: Date.now(), stats: window.tfRideStats.statsOf(pts, t0, pts.at(-1)[3], null, sport) });
      tx.oncomplete = () => { r.result.close(); ok(); }; tx.onerror = () => no(tx.error);
    };
    r.onerror = () => no(r.error);
  }), T0);
}

// p: phone-test.mjs phone() ({ page }); desk: computer size; app: { standIn, args }, phone-test.mjs appStandIn as an app
// build with native 3D (the phone's own map under the page). Gives the list of what is wrong.
export async function pageOverProblems(p, SITE, { sport = "ski", desk = false, app = null } = {}) {
  const android = !!app && app.args.platform === "android";
  let at = "opening the map";   // the step under way, said with a failure
  // An error with no text would show as nothing at all in the report (2026-12-28, pull request 1528: just " · "):
  // it says its type, its stack and the step it came in. Safari's engine leaves the text out of some.
  p.nameless = [];
  p.page.on("pageerror", (e) => {
    if (String(e.message || e).trim()) return;
    p.nameless.push(`an error with no text (type: ${e.name || "none"}; stack: ${String(e.stack || "").trim().replace(/\s*\n\s*/g, " | ").slice(0, 300) || "none"}; step: ${at})`);
  });
  const { page } = p, bad = [], title = sport === "ski" ? "Over test tour" : "Over test ride";
  if (app) await page.addInitScript(app.standIn, app.args);
  await page.addInitScript((sport) => {
    try {
      localStorage.setItem("tf:sport", JSON.stringify(sport));
      localStorage.setItem("tf:ridesSeen", "true");   // not this phone's first ride, which the map goes to by itself (rides.js)
      localStorage.setItem("tf:termsOk", JSON.stringify({ v: 99, at: 1 }));
    } catch {}
  }, sport);
  await page.goto(SITE + "index.html?nowelcome=1", { waitUntil: "load", timeout: 60_000 });
  await page.waitForFunction(() => window.tfLeaflet && window.tfRideStats && window.tfRide, null, { timeout: 30_000 });
  await page.waitForTimeout(3000);   // the first location answer and the sport's own scripts
  await putRides(page);
  // Saved map pictures are answered with their bytes, never the saved Blob: Safari's engine lost those now and then, about
  // one run of this check in three, and the map square stayed empty (2026-12-28). One that can't be read: no answer.
  const kept = await page.evaluate(async () => {
    const F = window.tfFiles, r = await F.response({ t: "image/png", b: { size: 3, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer } });
    const lost = await F.response({ t: "image/png", b: { size: 3, arrayBuffer: async () => { throw new Error("gone"); } } });
    return [...new Uint8Array(await r.arrayBuffer())].join() === "1,2,3" && r.headers.get("content-type") === "image/png" && !lost;
  }).catch(() => false);
  if (!kept) bad.push("a saved map picture isn't answered with its own bytes");
  // A place of the person's own, not the one the app opens at, and a mark a reload would lose.
  await page.evaluate(() => { window.__mark = 1; window.tfLeaflet.setView([50.32, -122.79], 13, { animate: false }); });
  await page.waitForTimeout(500);
  const now = () => page.evaluate(() => { const c = window.tfLeaflet.getCenter(); return { mark: window.__mark === 1, at: [c.lat.toFixed(3), c.lng.toFixed(3), window.tfLeaflet.getZoom()].join(" "), sport: document.getElementById("sport").value, d3: document.getElementById("map").classList.contains("is3d"), open: !!document.getElementById("pageOver"), tab: (document.querySelector("#tabbar [aria-current=true]") || { dataset: {} }).dataset.nav || "" }; });
  const was = await now();
  // The apps: the phone's own map stays open under the page, never closed or opened again, and a page over the map takes
  // every tap (native-map.js grid, 1: the phone's map).
  const native = () => page.evaluate(() => { const tm = window.__tm, g = (tm.layers || []).filter((l) => l.key === "under").map((l) => JSON.parse(l.data)).filter((d) => d.m).pop(); return { opens: tm.opens.length, closes: tm.closes, screen: tm.screen, map: g ? g.m.includes("1") : null }; });
  if (app && !(await page.evaluate(() => window.__tm.screen))) await page.evaluate(() => { const b = document.getElementById("native3dBtn") || document.getElementById("btn3d"); if (b) b.click(); });
  if (app) await page.waitForFunction(() => window.__tm.screen, null, { timeout: 15_000 }).catch(() => bad.push("the phone's own map never opened"));
  const wasNative = app ? await native() : null;
  const same = async (how, { tab } = {}) => {
    await page.waitForFunction(() => !document.getElementById("pageOver"), null, { timeout: 20_000 }).catch(() => {});
    await page.waitForTimeout(400);
    const n = await now();
    if (!n.mark) throw new Error(`${how}: the map page loaded again`);
    if (n.open) throw new Error(`${how}: the page is still over the map`);
    if (n.at !== was.at) bad.push(`${how}: the map moved from ${was.at} to ${n.at}`);
    if (n.sport !== was.sport || n.d3 !== was.d3) bad.push(`${how}: the sport or 3D changed`);
    if (app) { const a = await native(); if (!a.screen || a.opens !== wasNative.opens || a.closes !== wasNative.closes) bad.push(`${how}: the phone's own map was closed or opened again`); if (tab === "map" && a.map === false) bad.push(`${how}: taps no longer reach the phone's own map`); }
    if (tab && !desk && n.tab !== tab) bad.push(`${how}: the ${n.tab} tab shows, not ${tab}`);
  };
  const inside = page.frameLocator("#pageOver iframe");
  const openList = async (step) => {
    at = step;
    if (desk) { await page.click("#deskMenuBtn"); await page.click('#deskMenu [data-hub="tours"]'); }
    else { await page.click('#tabbar [data-nav="saved"]'); await page.waitForTimeout(400); await page.click('#hub [data-hub="tours"], #hub [data-wl="rides"]'); }
    await page.waitForFunction(() => !document.getElementById("tabbar") || document.getElementById("pageOver"), null, { timeout: 20_000 }).catch(() => {});
    if (!(await now().catch(() => ({}))).mark) throw new Error("My rides took the map page's place, so ‹ Map loads the whole app again");
    await inside.getByText(title).first().waitFor({ timeout: 20_000 });
    if (app) { await page.waitForTimeout(500); if ((await native()).map) bad.push("My rides over the map lets taps through to the phone's own map"); }
  };
  // Once on a busy computer a Back from Privacy to Help didn't arrive and nothing said why (2026-12-30, not seen again in 17
  // runs, idle or busy): a failure now says what each Back answered and which address it left the browser on.
  const backs = [];
  const goBack = async () => {
    if (android) return page.evaluate(() => window.__app.back());
    const said = await page.goBack({ waitUntil: "commit", timeout: 3000 }).then(() => "done", (e) => String(e.message || e).split("\n")[0].slice(0, 80));
    backs.push(`${at}: ${said}, ${page.url().replace(/^https?:\/\/[^/]+/, "")}`);
  };

  // Opened with a real tap on a link, as people do: a browser's own Back may pass over a step added with no tap.
  const tapOpen = async (url) => {
    await page.evaluate((u) => { const a = document.createElement("a"); a.id = "overTestLink"; a.href = u; a.textContent = "Open"; a.style.cssText = "position:fixed;top:40%;left:40%;z-index:99999;padding:20px;background:#fff"; document.body.append(a); }, url);
    await page.click("#overTestLink");
    await page.evaluate(() => document.getElementById("overTestLink").remove());
  };

  try {
    // ‹ Map: the map, as it was.
    await openList("‹ Map");
    await inside.locator("header .back").click();
    await same("‹ Map", { tab: "map" });
    // A recording and back, back: the list, then where it was opened from.
    await openList("a recording and Back");
    await inside.getByText(title).first().click();
    await inside.locator("#viewRide").waitFor({ timeout: 20_000 });
    await goBack();
    await inside.locator("#viewRides").waitFor({ timeout: 20_000 }).catch(() => bad.push("Back from a recording didn't show the list"));
    await goBack();
    await same("Back", { tab: "saved" });
    // Help, and its own link to the map.
    at = "Help";
    if (!desk) { await page.click('#tabbar [data-nav="more"]'); await page.waitForTimeout(400); await page.click('#hub [data-hub="support"]'); }
    else await page.evaluate(() => window.tfOver.open("support.html"));
    await inside.locator("a.back:visible").click();
    await same("Help", { tab: "map" });
    at = "Help and Privacy";
    // Help, then Privacy: back to Help, then the map. One more step back is the map page's own, not a page closed since.
    const len = await page.evaluate(() => history.length);
    await tapOpen("support.html");
    await inside.locator('a[href^="privacy"]:visible').first().click();
    await inside.locator("body").getByText(/privacy/i).first().waitFor({ timeout: 20_000 });
    await page.waitForFunction(() => /privacy/.test(document.querySelector("#pageOver iframe").contentWindow.location.pathname), null, { timeout: 20_000 });
    await page.waitForTimeout(300);
    await goBack();
    await page.waitForFunction(() => { const f = document.querySelector("#pageOver iframe"); return f && /support/.test(f.contentWindow.location.pathname) && f.contentWindow.tfFrameStep; }, null, { timeout: 20_000 }).catch(() => bad.push("Back from Privacy didn't show Help"));
    await goBack();
    await same("Help and Privacy");
    if (await page.evaluate((n) => !!(history.state && history.state.tfOver) || history.length > n + 1, len)) bad.push("Help and Privacy left steps behind in the browser's history");
    // Terms read while creating an account (2026-12-28 review): ‹ Map goes back to the half-filled form, never closes it.
    at = "Terms from Create an account";
    if (await page.evaluate(() => !!(window.tfAccount && window.tfAccount.enabled && !window.tfAccount.user && document.querySelector(".acct-btn")))) {
      await page.evaluate(() => { document.querySelector(".acct-btn").click(); document.getElementById("acctNew").click(); document.getElementById("acctEmail").value = "typed@example.com"; });
      await page.click('#acctLegal a[href^="terms"]');
      await inside.locator("a.back:visible").click();
      await same(at);
      const left = await page.evaluate(() => { const d = document.querySelector("dialog.acct"), was = d.open && !document.getElementById("acctLegal").hidden && document.getElementById("acctEmail").value; if (d.open) d.close(); return was; });
      if (left !== "typed@example.com") bad.push("Terms from Create an account: ‹ Map closed the half-filled form");
    } else bad.push("Create an account wasn't there to test");
    at = "a deleted recording";
    // A recording deleted right where it was opened: the list, then the map.
    await tapOpen("ride.html#ride/ride-over-gone");
    await page.waitForFunction(() => { const w = document.querySelector("#pageOver iframe").contentWindow; return w.location.hash === "#rides" && w.tfFramed; }, null, { timeout: 20_000 });
    await goBack();
    await same("Back after a deleted recording");
    // Opened again right after closing: the first one's own "closed", late on a busy computer, closed the second one too.
    at = "opened again at once";
    await page.evaluate(async () => {
      window.tfOver.open("support.html");
      const first = document.getElementById("pageOver");
      window.tfOver.leave("");
      while (window.tfOver.isOpen()) await new Promise((ok) => setTimeout(ok, 5));
      window.tfOver.open("support.html");
      first.dispatchEvent(new Event("close"));
    });
    await page.waitForTimeout(500);
    if (!(await now()).open) bad.push("a page opened again right after closing closes by itself");
    await page.evaluate(() => { if (window.tfOver.isOpen()) window.tfOver.leave(""); });
    await same("Opened again at once");
    at = "a page that didn't load";
    // A page that can't load says so and leaves the way back.
    await page.evaluate(() => window.tfOver.open("no-such-page.html"));
    await page.locator("#pageOver .po-wait p").waitFor({ timeout: 20_000 });
    await page.locator("#pageOver .po-wait button").click();
    await same("A page that didn't load");
    // A ride recording on the map: My rides leaves it, and the phone's GPS, alone.
    await page.evaluate(() => { window.__riding = window.tfRide.riding; window.tfRide.riding = () => true; });
    await openList("‹ Map while recording");
    const own = await page.evaluate(() => { const w = document.querySelector("#pageOver iframe").contentWindow; return w.tfFramed && !w.document.getElementById("viewRides").hidden && w.document.getElementById("rideTabs").hidden; });
    if (!own) bad.push("while a ride records, My rides doesn't open on its list");
    await inside.locator("header .back").click();
    await same("‹ Map while recording", { tab: "map" });
    await page.evaluate(() => { window.tfRide.riding = window.__riding; });
    // Open on the map: the same map page shows the recording (last: this one moves the map).
    await openList("Open on the map");
    await inside.getByText(title).first().click();
    await inside.locator("#rideMap .map-open").click();
    await page.waitForFunction((t) => { const b = document.querySelector(".rs-bar"); return b && !b.hidden && b.textContent.includes(t); }, title, { timeout: 20_000 }).catch(() => bad.push("Open on the map didn't show the recording"));
    const n = await now();
    if (!n.mark || n.open) bad.push("Open on the map loaded the map page again, or left the page over it");
  } catch (e) {
    const shown = await page.evaluate(() => { const f = document.querySelector("#pageOver iframe"); if (!f) return "no page over the map"; try { return `${f.contentWindow.location.href.replace(location.origin, "")}: ${f.contentDocument.body.innerText.replace(/\s+/g, " ").slice(0, 160)}`; } catch (x) { return String(x).slice(0, 80); } }).catch(() => "");
    bad.push(`${at}: ${String(e.message || e).split("\n")[0].slice(0, 200)} (${shown})`);
  }
  if (bad.length && backs.length) bad.push(`each Back: ${backs.join("; ")}`);
  return bad;
}

// phone-test.mjs: at iPhone size in Skiing and MTB, as both apps, or at computer size.
export async function pageOverCheck({ phone, SITE, SPORTS, DESK, desk, results, appStandIn, iosKeys, androidKeys }) {
  const app = async (platform) => ({ standIn: appStandIn, args: { platform, keys: [...(platform === "ios" ? await iosKeys() : await androidKeys())], admin: true, photos: "sharp" } });
  const runs = desk ? [["Computer", { desk: true }]]
    : [["Skiing", {}], ["Mountain biking", { sport: "mtb" }], ["iPhone app", { app: await app("ios") }], ["Android app", { app: await app("android") }]];
  for (const [name, o] of runs) {
    if (!SPORTS.includes(o.sport || "ski")) continue;
    const p = await phone(desk ? DESK : undefined);
    const bad = await pageOverProblems(p, SITE, o).catch((e) => [String(e.message || e).split("\n")[0].slice(0, 200)]);
    // "ttp://localhost.../<id>." is "Cannot load blob:...": a saved picture or file Safari's engine couldn't read back
    // (offline-store.js response, 2026-12-28), a fault too.
    const errors = [...p.errors, ...(p.nameless || [])].filter((e) => e.trim());
    const note = [...bad, ...errors].join(" · "), step = `${name}: My rides and Help open over the map, which stays as it was`;
    await p.ctx.close().catch(() => {});
    results.push({ sport: "app", step, ok: !note, note, shot: "" });
    console.log(`${note ? "✗" : "✓"} App builds: ${step}${note ? "\n    " + note : ""}`);
  }
}
