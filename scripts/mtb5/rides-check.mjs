// MTB bug hunt pass 5 (2026-12-18), rides and sharing: the checks that need the real pages (My rides, the map).
// Called by scripts/phone-test.mjs with its own helpers: pass5RideCheck({ phone, step, SITE, wait, SPORTS, ... }).
// The plain-logic half is scripts/mtb5/rides.test.mjs (node, no browser).
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { BUILT } from "./card-check.mjs";

export async function pass5RideCheck(h) {
  const { phone, step, SITE, wait, SPORTS } = h;
  if (!SPORTS.includes("mtb")) return;
  const dir = mkdtempSync(join(tmpdir(), "mtb5-rides-"));
  // The rides here are this check's own. The map behind them shows none of the trails, closures or roads the data jobs
  // hold today (every built file answers "not there"), so a step and the screen checks after it give the same answer
  // whatever was built last night (code review 2026-12-18).
  const ownData = (page) => page.route((u) => /localhost|127\.0\.0\.1/.test(u.hostname) && BUILT.test(u.pathname), (r) => r.fulfill({ status: 404, contentType: "application/json", body: "{}" }));
  // In the page: the saved rides (IndexedDB, the same database as ride.html)
  const putRides = (page, rides, clear) => page.evaluate(async ([rides, clear]) => {
    const db = await new Promise((ok, no) => { const r = indexedDB.open("trail-finder-rides", 1); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    await new Promise((ok) => { const t = db.transaction("rides", "readwrite"), os = t.objectStore("rides"); if (clear) os.clear(); rides.forEach((r) => os.put(r)); t.oncomplete = ok; });
    db.close();
  }, [rides, !!clear]);
  const allRides = (page) => page.evaluate(async () => {
    const db = await new Promise((ok) => { const r = indexedDB.open("trail-finder-rides", 1); r.onsuccess = () => ok(r.result); });
    const all = await new Promise((ok) => { const q = db.transaction("rides").objectStore("rides").getAll(); q.onsuccess = () => ok(q.result); });
    db.close();
    return all.map((x) => ({ id: x.id, title: x.title, sport: x.sport, n: x.points.length, breaks: x.breaks || [], stats: x.stats }));
  });
  const open = async (page, hash) => {
    await page.goto(SITE + "ride.html" + hash, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.reload({ waitUntil: "domcontentloaded" });   // a change of #hash alone does not load the page again
    await page.waitForFunction(() => window.tfRideFiles && window.tfRideStats && window.tfShare, null, { timeout: 20_000 });
  };
  const gpxOf = (name, lat0, o = {}) => `<?xml version="1.0"?><gpx version="1.1" creator="x" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${name}</name><trkseg>${Array.from({ length: 200 }, (_, i) =>
    `<trkpt lat="${(lat0 + i * 0.0001).toFixed(6)}" lon="-123.0"><ele>${(o.alt || 700) + i}</ele>${o.t0 ? `<time>${new Date(o.t0 + i * 4000).toISOString()}</time>` : ""}</trkpt>`).join("")}</trkseg></trk></gpx>`;

  // ---------- My rides: import and export ----------
  {
    const p = await phone(), { page } = p;
    await ownData(page);
    await page.route(/open-meteo/, (r) => r.abort());
    // D5: a ride with a Pause, exported as GPX and imported again, lost the Pause: 4.00 km / 800 s came back as 15.57 km /
    // 2,301 s. D6: and the 500 m the shuttle climbed during the Pause counted as climbing.
    await step(p, "mtbhunt", "Pass 5: a ride exported as GPX and imported again keeps its Pause", async () => {
      await open(page, "#rides");
      const pts = []; let t = Date.parse("2026-07-10T17:00:00Z");
      for (let i = 0; i <= 400; i++) pts.push([50.1 + i * 0.000045, -122.9, 600, t += 1000, 5]);
      const brk = pts.length; t += 25 * 60000;
      for (let i = 0; i <= 400; i++) pts.push([50.2 + i * 0.000045, -122.8, 1100 - i * 0.5, t += 1000, 5]);
      const stats = await page.evaluate(([pts, brk]) => window.tfRideStats.statsOf(pts, pts[0][3], pts[pts.length - 1][3], [brk]), [pts, brk]);
      if (stats.climb !== 0) throw new Error(`the ride counts ${stats.climb} m of climb across its Pause (D6)`);
      const ride = { id: "ride-" + pts[0][3], start: pts[0][3], end: t, points: pts, breaks: [brk], stats, saved: Date.now(), title: "Two laps", description: "", photoCount: 0, sport: "mtb" };
      await putRides(page, [ride], true);
      await open(page, "#ride/" + ride.id);
      const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 15_000 }), page.click("#gpxBtn")]);
      const file = join(dir, "two-laps.gpx"); await dl.saveAs(file);
      await putRides(page, [], true);
      await open(page, "#rides");
      await page.setInputFiles("#importFiles", file);
      await page.waitForFunction(() => /imported|already/i.test(document.getElementById("importMsg").textContent), null, { timeout: 20_000 });
      const back = (await allRides(page))[0];
      if (!back) throw new Error("the exported ride did not import");
      if (back.breaks.length !== 1) throw new Error(`the imported ride has ${back.breaks.length} pauses, not 1`);
      if (Math.abs(back.stats.dist - stats.dist) > 60) throw new Error(`${(stats.dist / 1000).toFixed(2)} km came back as ${(back.stats.dist / 1000).toFixed(2)} km`);
      if (Math.abs(back.stats.moving - stats.moving) > 30) throw new Error(`${Math.round(stats.moving)} s moving came back as ${Math.round(back.stats.moving)} s`);
      if (back.stats.climb !== 0) throw new Error(`the imported ride counts ${back.stats.climb} m of climb across its Pause`);
    }, 0);
    // D7: two different GPS files with no times, picked together, imported as one ("1 was already in My rides").
    await step(p, "mtbhunt", "Pass 5: two different files with no times import as two rides", async () => {
      await putRides(page, [], true);
      await open(page, "#rides");
      const a = join(dir, "a.gpx"), b = join(dir, "b.gpx");
      writeFileSync(a, gpxOf("North loop", 50.0)); writeFileSync(b, gpxOf("South loop", 49.7));
      await page.setInputFiles("#importFiles", [a, b]);
      await page.waitForFunction(() => /imported|already/i.test(document.getElementById("importMsg").textContent), null, { timeout: 20_000 });
      let got = await allRides(page);
      if (got.length !== 2) throw new Error(`${got.length} ride(s) kept of 2: ${JSON.stringify(got.map((r) => r.title))}; "${(await page.textContent("#importMsg")).trim().slice(0, 80)}"`);
      if (new Set(got.map((r) => r.id)).size !== 2) throw new Error("the two rides share one id");
      // the same file again is still the same ride
      await page.setInputFiles("#importFiles", a);
      await page.waitForFunction(() => /already/i.test(document.getElementById("importMsg").textContent), null, { timeout: 20_000 });
      got = await allRides(page);
      if (got.length !== 2) throw new Error(`the same file picked again made ${got.length} rides`);
    }, 0);
    // D4: a file with no type imported on MTB's My rides between November and May above 1,300 m vanished into Skiing's
    // My tours (the height and month rule for rides with no sport).
    await step(p, "mtbhunt", "Pass 5: a winter ride imported on MTB's My rides stays in My rides", async () => {
      await putRides(page, [], true);
      await open(page, "#rides");
      const f = join(dir, "winter.gpx"), s = join(dir, "tour.gpx");
      writeFileSync(f, gpxOf("Winter fat bike lap", 51.08, { alt: 1400, t0: Date.parse("2026-01-16T18:00:00Z") }));
      writeFileSync(s, gpxOf("Ski tour to the col", 51.3, { alt: 1900, t0: Date.parse("2026-01-17T18:00:00Z") }));
      await page.setInputFiles("#importFiles", [f, s]);
      await page.waitForFunction(() => /imported|already/i.test(document.getElementById("importMsg").textContent), null, { timeout: 20_000 });
      const got = await allRides(page), ride = got.find((r) => /fat bike/.test(r.title)), tour = got.find((r) => /Ski tour/.test(r.title));
      if (!ride || ride.sport !== "mtb") throw new Error(`the ride was saved with sport "${ride && ride.sport}", not "mtb"`);
      const kinds = await page.evaluate(async () => {
        const db = await new Promise((ok) => { const r = indexedDB.open("trail-finder-rides", 1); r.onsuccess = () => ok(r.result); });
        const all = await new Promise((ok) => { const q = db.transaction("rides").objectStore("rides").getAll(); q.onsuccess = () => ok(q.result); });
        db.close();
        return Object.fromEntries(all.map((r) => [r.title, window.tfRideFiles.kindOf(r)]));
      });
      if (kinds["Winter fat bike lap"] !== "mtb") throw new Error("the ride is filed as " + kinds["Winter fat bike lap"]);
      if (!tour || kinds["Ski tour to the col"] !== "ski") throw new Error("a file named as a ski tour is no longer filed as one");
      await page.evaluate(() => { location.hash = "#rides"; });
      await page.waitForFunction(() => /Winter fat bike lap/.test(document.getElementById("rideList").textContent), null, { timeout: 10_000 }).catch(() => { throw new Error("the ride isn't in My rides' list"); });
    }, 0);
    // D9: a ride left on Pause when the app closed got everything the phone's GPS kept during the Pause when it reopened.
    await step(p, "mtbhunt", "Pass 5: a ride on Pause takes no GPS points from the pause when the page reopens", async () => {
      const t0 = Date.now() - 20 * 60000;
      const cur = { id: "current", start: t0, paused: true, sport: "mtb", from: "ride", points: Array.from({ length: 30 }, (_, i) => [50.1 + i * 0.0001, -122.9, 700, t0 + i * 5000, 5]) };
      await page.evaluate(async (cur) => {
        const db = await new Promise((ok) => { const r = indexedDB.open("trail-finder-rides", 1); r.onsuccess = () => ok(r.result); });
        await new Promise((ok) => { const t = db.transaction("current", "readwrite"); t.objectStore("current").put(cur); t.oncomplete = ok; });
        db.close();
      }, cur);
      // The app's GPS, as native-gps.js gives it: it kept 40 fixes while the ride was paused
      await p.ctx.addInitScript(() => {
        const fake = { native: true, release() {}, recording: async () => false, battery: async () => [], watch: () => ({ native: true, stop() {}, catchUp: async () => {} }),
          leftover: async (pts) => { const z = pts[pts.length - 1]; for (let i = 1; i <= 40; i++) pts.push([z[0] + i * 0.001, z[1], 900, z[3] + i * 10000, 5]); return 40; } };
        Object.defineProperty(window, "tfGps", { get: () => fake, set() {}, configurable: true });
      });
      const read = () => page.evaluate(async () => {
        const db = await new Promise((ok) => { const r = indexedDB.open("trail-finder-rides", 1); r.onsuccess = () => ok(r.result); });
        const c = await new Promise((ok) => { const q = db.transaction("current").objectStore("current").get("current"); q.onsuccess = () => ok(q.result); });
        db.close(); return c ? c.points.length : -1;
      });
      await open(page, "");
      await wait(1200);
      const n1 = await read();
      if (n1 !== 30) throw new Error(`My rides added ${n1 - 30} points from the pause to the ride`);
      await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
      await page.waitForFunction(() => { const b = document.getElementById("navResumeText"); return b && b.textContent.trim(); }, null, { timeout: 40_000 }).catch(() => { throw new Error("the map did not offer to carry the ride on"); });
      const n2 = await read();
      if (n2 !== 30) throw new Error(`Ride mode added ${n2 - 30} points from the pause to the ride`);
      // done with the ride: dropped, so the "Unfinished ride" box isn't what the screen checks look at
      await page.evaluate(async () => {
        const db = await new Promise((ok) => { const r = indexedDB.open("trail-finder-rides", 1); r.onsuccess = () => ok(r.result); });
        await new Promise((ok) => { const t = db.transaction("current", "readwrite"); t.objectStore("current").clear(); t.oncomplete = ok; });
        db.close();
      });
      await page.goto(SITE + "ride.html#rides", { waitUntil: "domcontentloaded", timeout: 60_000 });
    }, 0);
    await p.ctx.close();
  }

  // ---------- "Help improve Trail Finder" (share.js) ----------
  {
    const p = await phone(), { page } = p;
    await ownData(page);
    const rpcs = [];
    let net = true, undo = true;   // false: no signal for share_ride / unshare_ride
    await page.route(/open-meteo/, (r) => r.abort());
    await page.route("**/rest/v1/rpc/**", (route) => {
      const u = route.request().url(), fn = u.split("/rpc/")[1].split("?")[0];
      let body = {}; try { body = JSON.parse(route.request().postData() || "{}"); } catch {}
      const n = (body.p_line || []).reduce((a, l) => a + l.length, 0);
      if (fn === "share_ride") {
        if (!net) return route.abort();
        // the server's own rules (supabase/ride-share.sql), and one ride it turns down for its shape
        const no = n < 20 || n > 8000 ? "line too short or too long" : body.p_line[0][0][0] < 49 ? "bad line" : "";
        rpcs.push({ fn, n, no });
        if (no) return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ message: no }) });
      } else if (fn === "unshare_ride") {
        if (!undo) return route.abort();
        rpcs.push({ fn });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: "1" });
    });
    const mk = (lat0, n, step, start, title) => {
      const pts = []; let t = start;
      for (let i = 0; i < n; i++) pts.push([lat0 + i * step, -122.9 + Math.sin(i / 300) * 0.01, 700, t += 1500, 5]);
      return { id: "ride-" + pts[0][3], start: pts[0][3], end: t, points: pts, stats: { dist: 1, moving: 1 }, saved: 1, title, description: "", photoCount: 0, sport: "mtb" };
    };
    const turned = mk(48.5, 2000, 0.00007, Date.parse("2026-07-30T15:00:00Z"), "Turned down");
    const long = mk(50.0, 9500, 0.0001, Date.parse("2026-08-01T15:00:00Z"), "Long day");
    const short = mk(49.5, 2000, 0.00007, Date.parse("2026-08-02T15:00:00Z"), "Evening ride");
    const shareOn = () => page.evaluate(() => {
      Object.keys(localStorage).filter((k) => /^tf:share/.test(k)).forEach((k) => localStorage.removeItem(k));
      localStorage.setItem("tf:shareOn", "true"); localStorage.setItem("tf:shareKey", JSON.stringify(crypto.randomUUID()));
      localStorage.setItem("tf:sharePast", "true"); localStorage.setItem("tf:shareFrom", "0");
    });
    const line = async () => (await page.textContent("#rShare")).replace(/\s+/g, " ").trim();
    // D3: a 100 km ride (over the server's 8,000 points) was refused for good, its line showed the server's own words,
    // and every later ride was never sent.
    await step(p, "mtbhunt", "Pass 5: a long ride is shared, and one refused ride doesn't stop the others", async () => {
      await open(page, "#rides");
      await putRides(page, [turned, long, short], true);
      await shareOn();
      await open(page, "#rides");
      await page.waitForFunction(() => /couldn't be shared|Couldn't share/.test(document.getElementById("shareBox").textContent), null, { timeout: 30_000 }).catch(() => {});
      const sent = rpcs.filter((x) => x.fn === "share_ride");
      const ok = sent.filter((x) => !x.no);
      if (sent.some((x) => x.n > 8000)) throw new Error(`a line of ${sent.find((x) => x.n > 8000).n} points was sent (the server takes 8,000)`);
      if (ok.length !== 2) throw new Error(`${ok.length} of the 2 good rides were shared (${JSON.stringify(sent)})`);
      if (!ok.some((x) => x.n > 7000)) throw new Error("the long ride was thinned too far: " + JSON.stringify(ok));
      const box = (await page.textContent("#shareBox")).replace(/\s+/g, " ");
      if (/bad line|too short or too long/.test(box)) throw new Error("the server's own words show: " + box.slice(0, 160));
      if (!/1 ride couldn't be shared\. It is tried again next time\./.test(box)) throw new Error("no plain line about the ride that wasn't shared: " + box.slice(0, 200));
    }, 0);
    // D2: "Don't share this ride" on a phone that had not sent the ride itself said "Not shared" and never took it back
    // from the server. With no signal it now waits, says so, and deletes it once online.
    await step(p, "mtbhunt", "Pass 5: Don't share this ride deletes the shared copy, also one sent by another phone", async () => {
      await putRides(page, [short], true);
      await shareOn();
      net = false; undo = false; rpcs.length = 0;      // this phone can't send it, so it has no record of it ("Will be shared")
      await open(page, "#ride/" + short.id);
      await page.waitForFunction(() => /Don't share this ride/.test(document.getElementById("rShare").textContent), null, { timeout: 15_000 });
      await page.click("#rShare button");
      await page.waitForFunction(() => !/Don't share this ride/.test(document.getElementById("rShare").textContent), null, { timeout: 10_000 });
      let said = await line();
      if (/^Not shared\./.test(said)) throw new Error("it says \"Not shared.\" while the delete could not reach the server");
      if (!/Won't be shared\. If a copy was already shared, it is deleted once you are back online\./.test(said)) throw new Error("no line saying the delete waits: " + said);
      undo = true;
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      await page.waitForFunction(() => /^\s*Not shared\./.test(document.getElementById("rShare").textContent), null, { timeout: 10_000 }).catch(() => {});
      said = await line();
      if (!rpcs.some((x) => x.fn === "unshare_ride")) throw new Error("the ride was never deleted from the server (" + said + ")");
      if (!/^Not shared\./.test(said)) throw new Error("after the delete went through it says: " + said);
    }, 0);
    // D1: the kept-back list lived on the device only and was cleared at Sign out, while the switch came back from the
    // account: after signing out and in (or on the rider's other phone) the ride was shared again.
    await step(p, "mtbhunt", "Pass 5: a ride kept back stays kept back after signing out and in", async () => {
      const src = readFileSync(fileURLToPath(new URL("../../account.js", import.meta.url)), "utf8");
      const settings = [...(/const SETTINGS\s*=\s*\[([\s\S]*?)\];/.exec(src) || ["", ""])[1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
      const left = await page.evaluate((settings) => {
        // The account keeps its settings; Sign out takes the rider's own things off the device (account.js clearDevice)
        const acc = {}; settings.forEach((k) => { const v = localStorage.getItem("tf:" + k); if (v != null) acc[k] = v; });
        window.tfAccount.personalKeys().forEach((k) => localStorage.removeItem(k));
        const left = Object.keys(localStorage).filter((k) => /^tf:share(Keep|No|Sent|Yes)$/.test(k));
        Object.entries(acc).forEach(([k, v]) => localStorage.setItem("tf:" + k, v));   // signed in again: the account's settings
        return left;
      }, settings);
      if (!settings.includes("shareOn")) throw new Error("the test could not read account.js's SETTINGS list");
      if (left.length) throw new Error("Sign out leaves on the phone: " + left.join(", "));
      net = true; rpcs.length = 0;
      await open(page, "#ride/" + short.id);
      await page.waitForFunction(() => document.getElementById("rShare").textContent.trim(), null, { timeout: 15_000 });
      await wait(1500);
      const said = await line();
      if (rpcs.some((x) => x.fn === "share_ride")) throw new Error("the ride was shared again (" + said + ")");
      if (!/^Not shared\./.test(said)) throw new Error("the ride reads: " + said);
      // "Share this ride" still brings it back
      await page.click("#rShare button");
      await page.waitForFunction(() => /^\s*Shared to help/.test(document.getElementById("rShare").textContent), null, { timeout: 10_000 }).catch(() => {});
      if (!rpcs.some((x) => x.fn === "share_ride" && !x.no)) throw new Error("Share this ride did not share it: " + (await line()));
    }, 0);
    await p.ctx.close();
  }

  // ---------- the map's My rides ----------
  {
    const p = await phone(), { page } = p;
    await ownData(page);
    // D8: the map's My rides drew one straight line across a Pause (a shuttle between two laps).
    await step(p, "mtbhunt", "Pass 5: the map's My rides draws no line across a Pause", async () => {
      await page.goto(SITE + "ride.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
      const t0 = Date.parse("2026-07-10T17:00:00Z"), pts = [];
      for (let i = 0; i <= 100; i++) pts.push([50.1 + i * 0.00018, -122.9, 700, t0 + i * 4000, 5]);
      const brk = pts.length;
      for (let i = 0; i <= 100; i++) pts.push([50.2 + i * 0.00018, -122.8, 900, t0 + 3600000 + i * 4000, 5]);
      await putRides(page, [{ id: "ride-" + t0, start: t0, end: t0 + 4000000, points: pts, breaks: [brk], stats: { dist: 4000, moving: 800 }, saved: 1, title: "Two laps", description: "", photoCount: 0, sport: "mtb" }], true);
      await page.evaluate(() => { localStorage.removeItem("tf:ridesSeen"); localStorage.setItem("tf:rides", "true"); });
      await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
      await page.waitForFunction(() => window.tfRiddenGps && window.tfRideFiles && window.tfMtbLayers && window.L, null, { timeout: 30_000 });
      const parts = await page.waitForFunction(() => {
        const L = window.L; let out = null;
        const walk = (l) => { if (l instanceof L.LayerGroup) l.eachLayer(walk); else if (l instanceof L.Polyline && l.options.weight === 3 && l.options.interactive === false) { const ll = l.getLatLngs(); if (ll.flat(2).length > 100) out = Array.isArray(ll[0]) ? ll.length : 1; } };
        window.tfMtbLayers.forEach(walk);
        return out;
      }, null, { timeout: 20_000 }).then((h) => h.jsonValue()).catch(() => 0);
      if (!parts) throw new Error("the ride isn't drawn on the map");
      if (parts !== 2) throw new Error(`the ride is drawn as ${parts} line(s), not one per piece (2)`);
    }, 0);
    await p.ctx.close();
  }
}
