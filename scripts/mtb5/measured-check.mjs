// Measured snow (alex 2026-12-30: "I was there on the 26th and it was like maybe 20 centimeters of snow. In the village"):
// Environment Canada's snow analysis read 1 cm at Pemberton's station, which had measured 18 that day and 8 now, so Where to
// ride today left most valley trails out of "likely under snow". Where the analysis has next to none, a station nearby that
// measured 5 cm or more says the snow. Called by scripts/phone-test.mjs with its own helpers.
import { BUILT } from "./card-check.mjs";

export async function measuredSnowCheck({ phone, step, SITE, SPORTS }) {
  if (!SPORTS.includes("mtb")) return;
  const json = (r, body, status = 200) => r.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
  const p = await phone(), { page } = p, S = "mtbhunt", N = "Measured snow: ";
  // Heights (m) of the spots read: the village and a trail above it, a spot 28 km away, and one far below its station.
  const VILLAGE = "50.32,-122.80", HILL = "50.34,-122.76", FAR = "50.56,-122.90", LOW = "50.24,-122.96", at = Date.now() - 90 * 60000;
  const day = new Date().toISOString().slice(0, 10), cell = (el) => [day, `${day}T08:00`, [0.26, 0, 4, 3], [], el];
  await page.route((u) => /localhost|127\.0\.0\.1/.test(u.hostname) && BUILT.test(u.pathname), (r) => json(r, {}, 404));
  await page.route("**/data/loam-now.json", (r) => json(r, { v: 1, at: new Date(Date.now() - 2 * 3600e3).toISOString(), cells: { [VILLAGE]: cell(215), [HILL]: cell(420), [FAR]: cell(300), [LOW]: cell(300) } }));
  await page.route("**/data/snow-measured.json", (r) => json(r, { v: 1, at: new Date(at).toISOString(), s: [[50.3056, -122.7339, 207, 8], [50.23, -122.97, 900, 60]] }));
  // The analysis: 1 cm everywhere.
  await page.route("https://geo.weather.gc.ca/**", (r) => {
    const u = decodeURIComponent(r.request().url()), la = +(/lat\((-?[\d.]+),/.exec(u) || [])[1], lo = +(/long\((-?[\d.]+),/.exec(u) || [])[1], row = Array(23).fill("0.01").join(" ");
    return r.fulfill({ contentType: "text/plain", headers: { "access-control-allow-origin": "*" }, body: `ncols 23\nnrows 23\nxllcorner ${lo}\nyllcorner ${la}\ncellsize 0.0225\nNODATA_value -999\n${Array(23).fill(row).join("\n")}\n` });
  });
  await p.ctx.addInitScript(() => { try { localStorage.setItem("tf:sport", JSON.stringify("mtb")); localStorage.setItem("tf:welcomed", "1"); } catch {} });
  let ready = false;
  await step(p, S, N + "open the app", async () => {
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
    await page.waitForFunction(() => window.tfTodayOpen0 && window.tfToday && window.tfSnowReadAt && window.tfZoneTrails && window.tfLoam, null, { timeout: 30_000 });
    ready = true;
  }, 300);
  if (!ready) { await p.ctx.close(); return; }

  await step(p, S, N + "a station's snow is used where the estimate missed it, and only there", async () => {
    const r = await page.evaluate(async (keys) => {
      const pts = keys.map((k) => k.split(",").map(Number));
      await window.tfSnowAt(pts); await window.tfLoam.snowReady(keys);
      return { cm: await window.tfSnowAt(pts), src: window.tfSnowSrcAt(pts), at: window.tfSnowReadAt(pts), asOf: window.tfSnowAsOf(pts), ends: window.tfLoam.ends([{ lat: 50.32, lon: -122.8, e: 215 }, { lat: 50.56, lon: -122.9, e: 900 }]), road: window.tfLoam.snowLL(50.32, -122.8, 215), noHeight: window.tfLoam.snowLL(50.32, -122.8) };
    }, [VILLAGE, HILL, FAR, LOW]);
    if (r.cm[0] !== 8 || r.cm[1] !== 8) throw new Error(`Pemberton reads ${r.cm[0]} and ${r.cm[1]} cm where its station measured 8`);
    if (r.src[0] !== "st" || Math.abs(r.at[0] - at) > 1000) throw new Error(`its source is "${r.src[0]}", read ${new Date(r.at[0]).toISOString()}`);
    // Loops takes its "read at" from this one: not the time now.
    if (Math.abs(r.asOf[0] - at) > 1000 || r.asOf[2] !== null) throw new Error(`Loops would say it was read ${r.asOf[0]}`);
    if (r.ends.a !== 8 || r.ends.b !== 1 || r.ends.st !== 1) throw new Error(`a trail's ends read ${JSON.stringify(r.ends)}`);
    if (r.cm[2] !== 1 || r.src[2] !== "ec") throw new Error(`a spot 28 km away reads ${r.cm[2]} cm (${r.src[2]})`);
    if (r.cm[3] !== 1) throw new Error(`a spot 600 m below a station reads its ${r.cm[3]} cm`);
    if (r.road !== 8 || r.noHeight !== 1) throw new Error(`a road reads ${r.road} cm, a point with no height ${r.noHeight}`);
  }, 0);

  await step(p, S, N + "Where to ride today says the valley is under snow, with the source and time", async () => {
    await page.evaluate(([v, h]) => {
      const W = window, ll = (k) => k.split(",").map(Number);
      W.tfToday.you = () => ({ lat: 50.32, lng: -122.8 });
      W.tfZoneTrails = async (z) => (z === "pem" ? [v, h].map((k, i) => ({ name: "Test " + i, c: ll(k), ids: [9200000 + i], v: null })) : []);
      W.tfTodayOpen();
    }, [VILLAGE, HILL]);
    await page.waitForFunction(() => { const e = document.querySelector("#tdAreas .td-loam"); return e && !/Checking/.test(e.textContent); }, null, { timeout: 10_000 });
    const r = await page.evaluate(() => ({ by: document.getElementById("tdSnowBy").textContent, areas: [...document.querySelectorAll("#tdAreas .td-area")].map((e) => e.innerText), at: window.tfAsOf(window.tfSnowReadAt([[50.32, -122.8]])[0]) }));
    if (!r.areas.length || r.areas.some((t) => !/likely under snow|snow likely on the trails/i.test(t) || !/up to about 8 cm/i.test(t))) throw new Error(`an area reads "${r.areas.join(" / ").replace(/\s+/g, " ")}"`);
    if (r.by !== `Snow: Environment Canada snow station nearby, an estimate, read ${r.at}`) throw new Error(`the snow line reads "${r.by}"`);
  }, 0);
  // 2026-12-31: the snow line took about 3 s: the readings waited for the trail lists, then for the park reports. Now
  // the snow around the spot is asked for while the lists load, and the spots' readings while the park reports load.
  await step(p, S, N + "Where to ride today asks for the snow while the trail lists and park reports load", async () => {
    const asked = page.waitForRequest((r) => /CaLDAS/.test(r.url()) && /lat\(49,/.test(decodeURIComponent(r.url())), { timeout: 5000 }).then(() => page.evaluate(() => window.__lists), () => "never");
    await page.evaluate(() => {
      const W = window, C = W.tfClosures, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), snowAt = W.tfSnowAt, closedNow = C.closedNow;
      W.__lists = "loading"; W.__snow = "";
      W.tfToday.you = () => ({ lat: 49.25, lng: -121.75 });
      W.tfZoneTrails = async () => { await wait(1500); W.__lists = "in"; return [{ name: "Test early", c: [49.25, -121.75], ids: [9200009], v: null }]; };
      let reports = "loading";
      C.closedNow = async () => { await wait(500); reports = "in"; return null; };
      W.tfSnowAt = (pts) => { W.__snow = W.__snow || reports; W.tfSnowAt = snowAt; return snowAt(pts); };
      W.__back = () => { C.closedNow = closedNow; W.tfSnowAt = snowAt; };
      W.tfTodayOpen();
    });
    const early = await asked;
    await page.waitForFunction(() => window.__snow, null, { timeout: 5000 });
    const snow = await page.evaluate(() => { window.__back(); document.querySelector("dialog.today").close(); return window.__snow; });
    if (early !== "loading") throw new Error(`the snow was asked for ${early === "in" ? "only after the trail lists" : "never"}`);
    if (snow !== "loading") throw new Error("the readings waited for the park reports");
  }, 0);
  await p.ctx.close();
}
