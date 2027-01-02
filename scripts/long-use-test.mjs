// Long use: hours of recording with the phone locked, a storage that iOS closed, and many sport switches. The ride
// part is run by phone-test.mjs, the memory part by speed-check.mjs (Chromium: Safari's engine doesn't say how much it holds).
// Found by the long-use test of 2027-01-01 (alex: "Start many big test"), before anyone reported them:
//  - coming back to a ride recorded with the phone locked drew every missed fix one by one: 30 min of riding = a page that
//    stood still 32 s on a slowed computer;
//  - with the page's storage closed while the app slept, Save failed in silence and the phone's own copy was deleted;
//  - each visit to Adventure moto kept its road zones in memory for good, about 10 MB a visit.

// The phone's own GPS, as TrailGpsPlugin.swift answers the page: it keeps every fix in a file until it is stopped.
const phoneGps = () => {
  localStorage.setItem("tf:sport", JSON.stringify("mtb")); localStorage.setItem("tf:todayAuto", "false"); localStorage.setItem("tf:appUpdateSeen", "99999:" + Date.now());
  localStorage.setItem("tf:termsOk", JSON.stringify({ v: 99, at: Date.now() }));
  const G = (window.__gps = { file: [], stops: 0, subs: [], dbs: [], full: false });
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "ios", isPluginAvailable: () => false, PluginHeaders: [{ name: "TrailGps" }], Plugins: {},
    addListener: (p, n, f) => { if (n === "fix") G.subs.push(f); return { remove() { G.subs = G.subs.filter((x) => x !== f); } }; },
    nativePromise: async (p, m, o) => {
      if (p !== "TrailGps") throw new Error("not here");
      if (m === "stop") { G.stops++; G.file = []; }
      return m === "fixes" ? { fixes: G.file.filter((f) => f.time > (o.after || 0)), running: !G.stops, recording: !G.stops } : {};
    } };
  const open = indexedDB.open.bind(indexedDB);
  indexedDB.open = (...a) => { const r = open(...a); r.addEventListener("success", () => G.dbs.push(r.result)); return r; };
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...a) { if (G.full) throw new DOMException("full", "QuotaExceededError"); return put.apply(this, a); };
};

export async function lockedRideProblems({ page, ctx }, SITE) {
  let keepOn = true;   // the answer to "End the ride anyway?"
  const bad = [], said = [], MIN = 30, wait = (ms) => page.waitForTimeout(ms);
  page.on("dialog", (d) => { said.push(d.message()); (keepOn && /gone for good/.test(d.message()) ? d.dismiss() : d.accept()).catch(() => {}); });
  await ctx.addInitScript(phoneGps);
  // Opened with no ride to carry on, the page stops the phone's GPS once (navigate.js offerResume). Waited for: on a slow
  // computer that stop came after the test's own ride was set up, and read as Save deleting the phone's copy (PR 1614).
  const opened = async () => {
    await page.goto(SITE, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForFunction(() => window.tfRide && window.tfRide.start && window.tfGps && window.__gps.stops, null, { timeout: 30_000 });
  };
  await opened();
  const stored = () => page.evaluate(() => new Promise((ok) => {
    const r = indexedDB.open("trail-finder-rides", 1);
    r.onsuccess = () => { const t = r.result.transaction(["rides", "current"]), a = t.objectStore("current").getAll(), b = t.objectStore("rides").getAll();
      t.oncomplete = () => { r.result.close(); const n = (l) => l.map((x) => x.points.length); ok({ now: n(a.result.filter((x) => !x.dropped)), kept: n(a.result.filter((x) => x.dropped)), saved: n(b.result) }); }; };
  }));
  // A ride started two hours ago, carried on.
  const carry = async (sport) => {
    await page.evaluate((sport) => new Promise((ok) => {
      const t = Date.now() - 2 * 3600e3; Object.assign(window.__gps, { t: t + 10e3, k: 0, stops: 0, file: [] });
      const r = indexedDB.open("trail-finder-rides", 1);
      r.onsuccess = () => { const x = r.result.transaction("current", "readwrite"); x.objectStore("current").put({ id: "current", start: t, sport, points: [[50.1163, -122.9574, 700, t + 5e3, 5]] }); x.oncomplete = () => { r.result.close(); ok(); }; };
    }), sport);
    await page.evaluate(() => window.tfRide.start({ carried: true }));
    await page.waitForSelector(".app.riding", { timeout: 10_000 });
    await wait(800);
  };
  // The phone is locked for some minutes (one fix a second, about 9 m apart), then picked up: how long the page stands still.
  const locked = (min) => page.evaluate(async (n) => {
    const G = window.__gps, show = (v) => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v }); document.dispatchEvent(new Event("visibilitychange")); };
    for (let i = 0; i < n; i++, G.k++, G.t += 1000) { const up = Math.abs(200 - (G.k % 400)); G.file.push({ lat: 50.1163 + 0.00008 * up, lon: -122.9574 - 0.00001 * G.k, alt: 700 + up, acc: 5, time: G.t, speed: 8, heading: 90 }); }
    show("hidden");
    const t = performance.now();
    show("visible");
    await new Promise((r) => setTimeout(r, 60));
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    return Math.round(performance.now() - t);
  }, min * 60);
  const stop = async (btn) => {
    await page.evaluate(() => { const t = document.getElementById("navTip"); if (t) t.hidden = true; });
    if (await page.evaluate(() => document.getElementById("navAsk").hidden)) { await page.click("#navStop", { timeout: 5000 }); await wait(1500); }   // the buttons rest 0.7 s (a double tap on Stop)
    await page.click(btn, { timeout: 5000 }); await wait(1500);
  };
  const dead = () => page.evaluate(() => window.__gps.dbs.forEach((d) => { try { d.close(); } catch {} }));
  const riding = () => page.evaluate(() => !!document.querySelector(".app.riding"));
  const stops = () => page.evaluate(() => window.__gps.stops);

  // A moto ride carried on while Mountain biking is on screen says it's a moto ride (its check-in alarm needs it).
  await page.evaluate(() => addEventListener("tf:ride", (e) => { if (e.detail.on) window.__rideSport = e.detail.sport; }));
  await carry("moto");
  const sport = await page.evaluate(() => [window.__rideSport, window.tfRide.sport && window.tfRide.sport()].join());
  if (sport !== "moto,moto") bad.push(`a moto ride carried on in Mountain biking says its sport is "${sport}"`);
  const ms = await locked(MIN);
  if (ms > 2000) bad.push(`coming back after ${MIN} min locked: the page stood still ${(ms / 1000).toFixed(1)} s (limit 2 s)`);
  await wait(300);
  let s = await stored();
  const all = MIN * 60 * 0.95;   // all but a few where the line turns (under 5 m apart isn't kept)
  if (!(s.now[0] > all)) bad.push(`after ${MIN} min locked only ${s.now[0]} points are stored`);
  const before = s.now[0];
  // iOS closes the storage while the app sleeps: the rest of the ride is kept too, and saved.
  await dead(); await locked(10); await stop("#navSave");
  s = await stored();
  if (!(Math.max(0, ...s.saved, ...s.now) > before + 500)) bad.push(`with the storage closed in the background, Save left ${JSON.stringify(s)} of more than ${before + 500} points`);
  // A phone with no room left: Save and Don't save say so, and the ride and the phone's own copy stay.
  await opened();
  await carry("mtb"); await locked(2); await wait(300);
  for (const [name, btn] of [["Save", "#navSave"], ["Don't save", "#navDrop"]]) {
    said.length = 0;
    await page.evaluate(() => { window.__gps.full = true; });
    await stop(btn);
    const on = await riding(), n = await stops();
    if (!on || n) { bad.push(`${name} with the phone's storage full ${on ? "deletes the phone's own copy" : "ends the ride"} (stops: ${n}, said: ${said.join(" / ") || "nothing"})`); return bad; }
    if (!said.some((t) => /storage may be full/.test(t))) bad.push(`${name} with the phone's storage full says nothing (${said.join(" / ")})`);
  }
  // ...and a ride that can't be kept can still be ended, once the rider says so.
  keepOn = false; await stop("#navDrop");
  if (await riding()) bad.push("with the phone's storage full a ride can't be ended at all");
  return bad;
}

// Adventure moto's check-in alarm and the fixes from while the phone was locked, which come in all at once (moto.js
// noteMove): each counts at its own time, and a ringing alarm stops only for a move made after it came up.
export function lateFixProblems(moto) {
  const src = (moto.match(/function noteMove\([\s\S]*?\n\s*\}(?=\n)/) || [])[0], bad = [];
  if (!src) return ["moto.js: noteMove isn't there to test"];
  const run = (ringAgo, fixAgo) => new Function("kmBetween", "ringAgo", "fixAgo", `
    const now = Date.now(); let moveAt = now - 9e6, moveP = [50, -123], moveT = 0, moveAcc = 5, fixAt = 0, fixP = null, ringAt = now - ringAgo, alarm = ringAgo ? 1 : null, alarmNative = false, ended = false, alarmEnd = () => { ended = true; };
    ${src}
    noteMove([50.01, -123], 5, now - fixAgo); return { ended, ago: now - moveAt };`)((a, b) => Math.abs(a[0] - b[0]) * 111, ringAgo, fixAgo);
  const still = run(0, 40 * 60e3).ago, before = run(60e3, 40 * 60e3), after = run(40 * 60e3, 60e3);
  if (Math.abs(still - 40 * 60e3) > 2000) bad.push("a fix from 40 min ago counts as moving now: the check-in alarm would ring late");
  if (before.ended) bad.push("a fix from before the alarm came up stops it");
  if (!after.ended) bad.push("riding on with the phone locked doesn't stop the alarm that was up");
  return bad;
}

// Mountain biking and Adventure moto by turns, the same map in view each time: how many MB each visit keeps after a
// clean-up. speed-check.mjs fails over MOTO_KEEPS. 3.9 before the fix (10 and more where a zone is fetched again), 0.6 after.
export const MOTO_KEEPS = 2;
export async function motoKeeps({ page, ctx }, SITE) {
  const VISITS = 8;
  await ctx.addInitScript(() => { localStorage.setItem("tf:sport", JSON.stringify("mtb")); localStorage.setItem("tf:todayAuto", "false"); localStorage.setItem("tf:termsOk", JSON.stringify({ v: 99, at: Date.now() })); });
  let roads = 0;
  page.on("response", (r) => { if (/\/ca\/r\/|\/roads-[\w-]+\.json/.test(r.url()) && r.ok()) roads++; });
  await page.goto(SITE, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForFunction(() => window.tfLeaflet && document.getElementById("sport"), null, { timeout: 30_000 });
  await page.waitForTimeout(3000);
  const cdp = await ctx.newCDPSession(page);
  const heap = async () => { await cdp.send("HeapProfiler.collectGarbage"); await cdp.send("HeapProfiler.collectGarbage"); return (await cdp.send("Runtime.getHeapUsage")).usedSize / 1048576; };
  const go = async (sport) => { await page.evaluate((x) => { const e = document.getElementById("sport"); e.value = x; e.dispatchEvent(new Event("change", { bubbles: true })); if (x === "moto") window.tfLeaflet.setView([49.72, -123.13], 11, { animate: false }); }, sport); await page.waitForTimeout(sport === "moto" ? 1800 : 400); };
  const visit = async () => { await go("moto"); await go("mtb"); };
  await visit(); await visit();
  const first = await heap();
  for (let i = 0; i < VISITS; i++) await visit();
  const last = await heap();
  if (!roads) throw new Error("no road file came, so nothing was measured");
  return { keeps: Math.max(0, Math.round((last - first) / VISITS * 10) / 10), first: Math.round(first), last: Math.round(last) };
}
