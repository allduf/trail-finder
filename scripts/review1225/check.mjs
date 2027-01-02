// Feature review of the shared features (alex's Friday burn, 2026-12-25): radar, clouds, smoke, old vs new photos, At
// this spot, place search, Directions, What's new. Called by scripts/phone-test.mjs with its own helpers:
// review1225Check({ phone, step, SITE, wait, SPORTS }).
// What the review found in the running app, each step below failing before its fix:
//  - Radar: after a tap on Next 3 days the line kept the radar's words for 1 to 3 s (it asked the server again for
//    numbers the picture already had); coming back to the app left the forecast for Latest; Rain or Snow tapped while the
//    forecast's times loaded lost the forecast.
//  - Clouds and smoke: "Now" stayed the hour they were turned on at, and a picked hour slid to a later one. Smoke's chart
//    with no signal said "No smoke forecast for this spot."
//  - Directions: Escape did nothing; the sheet stayed over another sport's map; Cancel after Add stop left an empty stop
//    and no route; Swap while your location was being found gave no route; Other maps kept the first destination.
//  - Old vs new photos: one dropped answer cut the list short, and it was kept as the whole list.
//  - At this spot: "checked now" on an answer up to 20 minutes old; a sunrise at midnight where the sun doesn't rise.
//  - Search: "50.1 N 122.9 W" found a street. What's new: its own full list ended with "more in More › What's new".
// Every answer from outside is made up here.
const HOUR = 3600e3, iso = (ms) => new Date(ms).toISOString().slice(0, 19) + "Z";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };

export async function review1225Check(h) {
  const { phone, step, SITE, wait, SPORTS } = h;
  const net = { slowInfo: 0, slowTimes: 0, noSmoke: false, noPic: false, dropTile: 0 };   // how the made-up servers behave now
  // The test's own clock starts at 10 past the hour, in the page and in the made-up servers: with the real one, the hour
  // could turn while a step waits ("Now moves on with the clock" read 27 h ahead for 28 at 19:00:02 UTC, 2027-01-01, PR 1598).
  const SHIFT = 10 * 60e3 - Date.now() % HOUR, clock = () => Date.now() + SHIFT;
  const json = (r, body) => r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(body) }).catch(() => {});

  async function geomet(r) {
    const u = new URL(r.request().url()), q = (k) => u.searchParams.get(k) || "", what = q("request"), lay = q("layer") || q("layers") || q("coverageid");
    if (what === "GetCapabilities") {
      const fc = /RDPS/.test(lay), smoke = !/RADAR|RDPS/.test(lay), now = clock();
      if (fc && net.slowTimes) await wait(net.slowTimes);
      const m6 = Math.floor(now / 360e3) * 360e3, h3 = Math.floor(now / (3 * HOUR)) * 3 * HOUR, h1 = Math.floor(now / HOUR) * HOUR;
      const t = fc ? `${iso(h3)}/${iso(h3 + 84 * HOUR)}/PT3H` : smoke ? `${iso(h1 - 6 * HOUR)}/${iso(h1 + 72 * HOUR)}/PT1H` : `${iso(m6 - 3 * HOUR)}/${iso(m6)}/PT6M`;
      return r.fulfill({ status: 200, contentType: "text/xml", headers: cors, body: `<Layer><Dimension name="time" units="ISO8601" default="x">${t}</Dimension><Dimension name="reference_time" units="ISO8601" default="${iso(h1 - 6 * HOUR)}">x</Dimension></Layer>` }).catch(() => {});
    }
    if (what === "GetCoverage") {   // 2 mm of rain in each 3 hours, no snow
      const [la, lo] = u.searchParams.getAll("subset").map((s) => s.match(/-?[\d.]+/g).map(Number)), cs = +(u.searchParams.getAll("resolution")[0].match(/[\d.]+/)[0]);
      const nc = Math.max(2, Math.round((lo[1] - lo[0]) / cs)), nr = Math.max(2, Math.round((la[1] - la[0]) / cs));
      const v = !/Rain/.test(lay) ? 0 : /3h/.test(lay) ? 2 : (Date.parse(q("time")) - clock() + 9 * HOUR) / (3 * HOUR) * 2;
      return r.fulfill({ status: 200, contentType: "text/plain", headers: cors, body: `ncols ${nc}\nnrows ${nr}\nxllcorner ${lo[0]}\nyllcorner ${la[0]}\ncellsize ${cs}\nNODATA_value -9999\n${Array(nr).fill(Array(nc).fill(v.toFixed(2)).join(" ")).join("\n")}\n` }).catch(() => {});
    }
    if (what === "GetFeatureInfo") {
      if (!/RADAR|RDPS/.test(lay) && net.noSmoke) return r.abort().catch(() => {});
      if (/RDPS/.test(lay) && net.slowInfo) await wait(net.slowInfo);
      return json(r, { features: [{ properties: { value: /RADAR/.test(lay) ? 0 : /RDPS/.test(lay) ? 2 : 2e-9 } }] });
    }
    if (net.noPic) return r.abort().catch(() => {});
    return r.fulfill({ status: 200, contentType: "image/png", headers: cors, body: PNG }).catch(() => {});
  }
  // Old vs new photos: 4 releases, each with its own photo here.
  const REL = Object.fromEntries(["2020-03-01", "2021-03-01", "2022-03-01", "2023-03-01"].map((d, i) => [String(i + 1), { itemTitle: `World Imagery (Wayback ${d})`,
    itemURL: "https://wayback.maptiles.arcgis.com/tile/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/" + (i + 1) + "/{level}/{row}/{col}", metadataLayerUrl: "" }]));
  const NEWS = { items: Array.from({ length: 60 }, (_, i) => ({ date: `2026-11-${String(30 - Math.floor(i / 2)).padStart(2, "0")}`, text: i === 1 ? "Snowmobile clubs' test line" : i === 2 ? "Resort lifts and Adventure moto test line" : `Test change ${i + 1}` })) };
  const LINE = "_kbvaBxytmhF_ibE_ibE";   // two points, in the route server's own code

  async function open(sport, lang) {
    const p = await phone(), { page } = p;
    // The clock can jump ahead (__skip), and what runs once a minute runs every half second.
    await page.addInitScript(([lang, shift]) => {
      const D = Date; window.__skip = 0;
      window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + shift + window.__skip); } static now() { return D.now() + shift + window.__skip; } };
      const si = window.setInterval; window.setInterval = (f, ms, ...a) => si(f, ms === 60000 ? 500 : ms, ...a);
      try { if (lang) localStorage.setItem("tf:lang", lang); } catch {}
    }, [lang || "", SHIFT]);
    await page.route(/geo\.weather\.gc\.ca\/geomet/, geomet);
    await page.route(/gibs\.earthdata\.nasa\.gov/, (r) => {
      const u = r.request().url(), t = Date.parse((/(\d{4}-\d\d-\d\dT\d\d:\d\d:00Z)/.exec(u) || [])[1]);
      return r.fulfill(/West/.test(u) && clock() - t < 50 * 60e3 ? { status: 404, headers: cors } : { status: 200, contentType: "image/png", headers: cors, body: PNG }).catch(() => {});
    });
    await page.route(/waybackconfig\.json/, (r) => json(r, REL));
    await page.route(/wayback\.maptiles\.arcgis\.com/, (r) => {
      const m = /tilemap\/(\d+)\//.exec(r.request().url());
      if (!m) return r.fulfill({ status: 200, contentType: "image/png", headers: cors, body: PNG }).catch(() => {});
      if (+m[1] === net.dropTile) return r.abort().catch(() => {});
      return json(r, { data: [1], select: [+m[1]] });
    });
    await page.route(/valhalla1\.openstreetmap\.de\/route/, (r) => json(r, { trip: { summary: { length: 32, time: 1440 }, legs: [{ shape: LINE, summary: { length: 32, time: 1440 },
      maneuvers: [{ type: 1, instruction: "Drive north.", begin_shape_index: 0, end_shape_index: 1, time: 1440, street_names: ["Test Road"] }, { type: 4, instruction: "Arrive.", begin_shape_index: 1, end_shape_index: 1, time: 0 }] }] } }));
    await page.route("**/data/changelog.json*", (r) => json(r, NEWS));
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(500);
    await page.keyboard.press("Escape").catch(() => {});
    await page.evaluate((s) => { try { localStorage.setItem("tf:map3d", "false"); } catch {} const el = document.getElementById("sport"); el.value = s; el.dispatchEvent(new Event("change")); }, sport);
    await page.waitForFunction((s) => s === "mtb" || document.body.classList.contains("sport-" + s), sport, { timeout: 20_000 });
    await page.evaluate(() => { if (document.querySelector("#map.is3d")) document.getElementById("btn3d").click(); window.tfLeaflet.setView([50.1163, -122.9574], 12); });
    await wait(600);
    return p;
  }
  const text = (page, sel) => page.evaluate((s) => ((document.querySelector(s) || {}).textContent || "").replace(/\s+/g, " ").trim(), sel);
  const until = (page, sel, re, what, ms = 8000) => page.waitForFunction(([s, re]) => new RegExp(re).test((document.querySelector(s) || {}).textContent || ""), [sel, re], { timeout: ms })
    .catch(async () => { throw new Error(`${what}: "${(await text(page, sel)).slice(0, 110)}"`); });
  const back = (page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  const tap = (page, sel) => page.evaluate((s) => document.querySelector(s).click(), sel);

  if (SPORTS.includes("mtb")) {
    const p = await open("mtb"), { page } = p;
    try {
      await step(p, "review", "Radar: Next 3 days' line follows the tap, and the time picked stays", async () => {
        await tap(page, "#radarBtn");
        await until(page, "#rdHere", "radar", "the radar's line");
        await page.waitForSelector("#rdJumpTot:not([hidden])", { timeout: 8000, state: "attached" });
        net.slowInfo = 1800;
        await tap(page, "#rdJumpTot");
        await until(page, "#rdHere", "^Forecast, next 3 days, to .+ map centre: \\d+ mm rain", "1.2 s after 3-day total the line reads", 1200);
        await back(page); await wait(700);
        if ((await text(page, "#rdWhen")) !== "3-day total") throw new Error(`coming back to the app moved the 3-day total to "${await text(page, "#rdWhen")}"`);
        net.slowInfo = 0;
        await page.evaluate(() => { const s = document.getElementById("rdFrame"); s.value = 10; s.dispatchEvent(new Event("input")); });
        const was = await text(page, "#rdWhen");
        await page.evaluate(() => { window.__skip = 0; });
        await tap(page, "#rdBar [data-k=rain]"); await wait(900);
        await tap(page, "#rdBar [data-k=snow]"); await wait(900);
        if ((await text(page, "#rdWhen")) !== was) throw new Error(`Rain or Snow moved the radar's time from ${was} to ${await text(page, "#rdWhen")}`);
        // Tapped twice while the forecast's times are still on their way
        net.slowTimes = 1200;
        await tap(page, "#rdBar [data-k=rain]"); await wait(300); await tap(page, "#rdBar [data-k=snow]"); await wait(3200);
        net.slowTimes = 0;
        if (await page.evaluate(() => document.getElementById("rdJumpTot").hidden)) throw new Error("the forecast is gone after Rain or Snow was tapped while it loaded");
        // A radar picture that doesn't come is said under the slider
        net.noPic = true;
        await tap(page, "#rdBar [data-j=radar]");
        await page.evaluate(() => { const s = document.getElementById("rdFrame"); s.value = 5; s.dispatchEvent(new Event("input")); });
        await until(page, "#rdHere", "Couldn't load the radar", "with no radar picture the line reads", 5000);
        net.noPic = false;
        await tap(page, "#radarBtn");
      }, 300);

      await step(p, "review", "Smoke and clouds: Now moves on with the clock, a picked hour keeps its time; no answer isn't no smoke", async () => {
        await tap(page, "#smokeBtn");
        await until(page, "#smHere", "Wildfire smoke", "smoke's line");
        await page.evaluate(() => { const s = document.getElementById("smHour"); s.value = 30; s.dispatchEvent(new Event("input")); });
        const was = await text(page, "#smWhen");
        await page.evaluate(() => { window.__skip = 2 * 3600e3; });
        await wait(1300);
        const r = await page.evaluate(() => [document.getElementById("smWhen").textContent, document.getElementById("smHour").value]);
        if (r[0] !== was || r[1] !== "28") throw new Error(`2 hours later ${was} (30 h ahead) reads ${r[0]} (${r[1]} h ahead)`);
        // The chart starts at the new "Now" too: its cursor stood an hour off for each hour gone.
        await page.evaluate(() => { window.__skip = 0; document.getElementById("smMore").open = true; });
        await page.waitForSelector("#smChart svg .sm-cur", { timeout: 8000, state: "attached" });
        await page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); const s = document.getElementById("smHour"); s.value = 30; s.dispatchEvent(new Event("input")); });
        await wait(400);
        await page.evaluate(() => { window.__skip = 2 * 3600e3; });
        await wait(1800);
        const day = await page.evaluate(() => [...document.querySelectorAll("#smChart svg text")].map((t) => t.textContent + Math.round(t.getAttribute("x"))).join());
        const now = await page.evaluate(() => { const m = document.getElementById("smMore"); m.open = false; return new Promise((r) => setTimeout(() => { m.open = true; setTimeout(() => r([...document.querySelectorAll("#smChart svg text")].map((t) => t.textContent + Math.round(t.getAttribute("x"))).join()), 900); }, 100)); });
        if (day !== now) throw new Error("smoke's open chart still starts two hours ago");
        await page.evaluate(() => { document.getElementById("smMore").open = false; });
        net.noSmoke = true;
        await page.evaluate(() => { window.tfLeaflet.setView([50.4, -122.5], 12, { animate: false }); document.getElementById("smMore").open = true; });
        await until(page, "#smChart", "Couldn't load", "smoke's chart with no answer");
        net.noSmoke = false;
        await page.evaluate(() => { window.__skip = 0; document.getElementById("smMore").open = false; document.getElementById("smokeBtn").click(); document.getElementById("cloudBtn").click(); });
        await wait(300);
        await page.evaluate(() => { const s = document.getElementById("clHour"); s.value = 30; s.dispatchEvent(new Event("input")); });
        // The satellite's time is the one of the satellite over the map: the west's is 30 minutes behind here.
        await page.evaluate(() => { const s = document.getElementById("clHour"); s.value = 0; s.dispatchEvent(new Event("input")); });
        await until(page, "#clHere", "Satellite", "the clouds' line");
        const west = (await text(page, "#clHere")).slice(0, 18);
        await page.evaluate(() => { window.tfLeaflet.setView([46.8, -71.2], 11, { animate: false }); }); await wait(900);
        if ((await text(page, "#clHere")).slice(0, 18) === west) throw new Error("in Quebec the clouds' line gives the western satellite's time");
        await page.evaluate(() => { const s = document.getElementById("clHour"); s.value = 30; s.dispatchEvent(new Event("input")); });
        const c0 = await text(page, "#clWhen");
        await page.evaluate(() => { window.__skip = 2 * 3600e3; });
        await wait(1300);
        const c1 = await text(page, "#clWhen");
        await page.evaluate(() => { window.__skip = 0; document.getElementById("cloudBtn").click(); });
        if (c1 !== c0) throw new Error(`2 hours later the clouds' ${c0} reads ${c1}`);
      }, 300);

      await step(p, "review", "Old vs new photos: a dropped answer isn't kept as the whole list", async () => {
        net.dropTile = 2;
        await page.evaluate(() => window.tfPhotoSlider.open());
        await until(page, "#psNote", "Couldn't reach all of the photo archive", "with an answer dropped the note reads");
        net.dropTile = 0;
        await page.evaluate(() => { window.tfPhotoSlider.setOn(false); window.tfPhotoSlider.open(); });
        await until(page, "#psNote", "^4 photos", "opened again the note reads");
        await page.evaluate(() => window.tfPhotoSlider.setOn(false));
      }, 300);

      await step(p, "review", "At this spot: when the fire list was read, and no sunrise where the sun stays down", async () => {
        const r = await page.evaluate(() => {
          const P = window.tfPointInfo, txt = (h) => { const d = document.createElement("div"); d.innerHTML = h; return d.textContent.replace(/\s+/g, " "); };
          const day = (sun) => ({ daily: { time: ["2026-12-25"], temperature_2m_max: [1], temperature_2m_min: [-5], weather_code: [3], sunrise: [sun], sunset: [sun] } });
          return { fire: txt(P.fireHtml({ bans: [], fires: [], at: new Date(2026, 11, 20, 9, 5).getTime() })), dark: txt(P.weatherHtml(day("1970-01-01T00:00"), {})), sun: txt(P.weatherHtml(day("2026-12-25T08:07"), {})),
            rec: txt(P.recHtml({ NUM_CAMP_SITES: 1 }, "REC0001")) };
        });
        if (!/checked Dec\.? 20/.test(r.fire)) throw new Error(`the fire line reads "${r.fire.slice(0, 160)}"`);
        if (/Sunrise/.test(r.dark)) throw new Error("a sunrise shows where the sun doesn't rise");
        if (!/Sunrise 8:07 a\.m\./.test(r.sun)) throw new Error(`the sunrise reads "${r.sun.slice(0, 120)}"`);
        if (/1 campsites/.test(r.rec)) throw new Error("a site with one campsite says \"1 campsites\"");
      }, 100);

      await step(p, "review", "Search: GPS points with letters or degrees and minutes", async () => {
        const bad = await page.evaluate(() => [["50.1 N 122.9 W", 50.1, -122.9], ["50°19'09\"N 122°48'10\"W", 50.31917, -122.80278], ["N50.1, W122.9", 50.1, -122.9], ["N 50.1 W 122.9", 50.1, -122.9], ["N50°19'09\" W122°48'10\"", 50.31917, -122.80278], ["122.9 O 50.1 N", 50.1, -122.9], ["50° 19.15' N, 122° 48.2' W", 50.31917, -122.80333],
          ["50.32, -122.80", 50.32, -122.8], ["12 Mile Creek", 0], ["Highway 99 N", 0], ["100 Mile House", 0], ["50.1 N 122.9 S", 0]]
          .filter(([q, la, lo]) => { const g = window.tfPlaceSearch.parseGps(q); return la ? !g || Math.abs(g[0] - la) + Math.abs(g[1] - lo) > 1e-3 : !!g; }).map((x) => x[0]));
        if (bad.length) throw new Error(`read wrong: ${bad.join(" | ")}`);
      }, 100);

      await step(p, "review", "What's new: the older changes open in the list", async () => {
        // It never pops up by itself; a dot on You says there is something new (alex 2026-12-28), and goes once it's opened.
        await page.evaluate(() => { localStorage.setItem("tf:newsSeen", JSON.stringify({ date: "2020-01-01", n: 1 })); window.dispatchEvent(new CustomEvent("tf:sport", { detail: "mtb" })); });
        await page.waitForFunction(() => document.body.classList.contains("wn-fresh"), null, { timeout: 8000 });
        await wait(3500);
        if (await page.evaluate(() => !!document.querySelector("dialog.wnew[open]"))) throw new Error("What's new popped up by itself");
        if (await page.evaluate(() => getComputedStyle(document.querySelector('#tabbar [data-nav="more"]'), "::after").width) !== "9px") throw new Error("no dot on the You tab");
        await page.evaluate(() => window.tfWhatsNew.open());
        if (await page.evaluate(() => document.body.classList.contains("wn-fresh"))) throw new Error("the dot stays after What's new was opened");
        await page.waitForSelector("dialog.wnew[open] li", { timeout: 5000 });
        const t = await text(page, "dialog.wnew");
        if (/more in More/.test(t)) throw new Error("the full list sends people to the list they are in");
        await tap(page, "dialog.wnew .wn-older");
        if (/Snowmobile clubs' test line/.test(await text(page, "dialog.wnew"))) throw new Error("a snowmobile line shows in Mountain biking");
        const n = await page.evaluate(() => document.querySelectorAll("dialog.wnew[open] li").length);
        if (n !== 59) throw new Error(`${n} of 59 changes show after Show older changes`);
        await tap(page, "dialog.wnew .wn-ok");
      }, 300);
    } finally { await p.ctx.close().catch(() => {}); }

    const f = await open("mtb", "fr");
    try {
      await step(f, "review", "French: radar and cloud times, kinds of place, At this spot, the measuring line", async () => {
        const left = await f.page.evaluate(() => [["Today 2 p.m.", /^Aujourd'hui 14 h$/], ["Satellite 3:05 p.m. · 40% cloud", /^Satellite, 15 h 05 · 40 % de nuages$/], ["Forecast · 40% cloud · in cloud above 1,500 m", /^Prévision · 40 % de nuages · dans les nuages au-dessus de 1\s500 m$/],
          ["Forecast, next 3 days, to Mon 5 p.m., map centre: 2 mm rain.", /^Prévision, 3 prochains jours, jusqu'à lun\. 17 h, centre de la carte : 2 mm de pluie\.$/], ["Here 680 m", /^Ici 680 m$/], ["Town · QC", /^Ville · QC$/],
          ["Pass · British Columbia", /^Col · Colombie-Britannique$/], ["Sunset 4:15 p.m.", /^Coucher du soleil à 16 h 15$/], ["5 campsites on record", /^5 emplacements de camping/], ["Icefishing", /^Pêche sur glace$/], ["Show older changes (20)", /plus anciens \(20\)$/],
          ["Sent with it:", /^Envoyé avec\s:$/]].filter(([en, fr]) => !fr.test(window.tfLang.t(en))).map(([en]) => `${en} → ${window.tfLang.t(en)}`));
        if (left.length) throw new Error(left.join(" | "));
      }, 100);
    } finally { await f.ctx.close().catch(() => {}); }
  }

  if (SPORTS.includes("moto")) {
    const p = await open("moto"), { page } = p;
    try {
      await step(p, "review", "Directions: Cancel, Swap, Other maps, Escape and another sport", async () => {
        const go = () => page.evaluate(() => window.tfGo.to({ lat: 50.3192, lon: -122.8026, name: "Test Town", ext: "https://maps.apple.com/?daddr=50.3192,-122.8026" }));
        const ready = () => page.waitForFunction(() => { const b = document.querySelector(".go-sheet [data-start]"); return b && !b.disabled; }, null, { timeout: 8000 });
        await page.evaluate(() => { window.tfRiskOk = async () => true; });
        await go(); await ready();
        const href = () => page.evaluate(() => (document.querySelector(".go-sheet [data-ext]") || {}).href || "");
        if (!/apple/.test(await href())) throw new Error("Other maps doesn't open the link that was tapped");
        await tap(page, ".go-sheet [data-add]"); await tap(page, ".go-sheet [data-cancel]"); await wait(300);
        let r = await page.evaluate(() => ({ rows: document.querySelectorAll(".go-stops li").length, start: !document.querySelector(".go-sheet [data-start]").disabled }));
        if (r.rows !== 2 || !r.start) throw new Error(`after Add stop and Cancel: ${r.rows} rows, Start ${r.start ? "on" : "off"}`);
        await tap(page, ".go-sheet [data-swap]"); await ready();
        if (/apple/.test(await href()) || !/origin=50\.31920/.test(await href())) throw new Error(`after Swap, Other maps opens ${await href()}`);
        // Swapped while your location is still being found
        await page.evaluate(() => { const g = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation); navigator.geolocation.getCurrentPosition = (ok, no, o) => setTimeout(() => g(ok, no, o), 900); });
        await go(); await wait(200); await tap(page, ".go-sheet [data-swap]");
        await ready().catch(() => { throw new Error("Swap while your location is being found: no route"); });
        await page.keyboard.press("Escape");
        if (!(await page.evaluate(() => document.querySelector(".go-sheet").hidden))) throw new Error("Escape doesn't close Directions");
        await go(); await ready();
        await page.evaluate(() => { const el = document.getElementById("sport"); el.value = "mtb"; el.dispatchEvent(new Event("change")); });
        await wait(800);
        if (!(await page.evaluate(() => document.querySelector(".go-sheet").hidden))) throw new Error("Directions stays open over Mountain biking");
      }, 300);
    } finally { await p.ctx.close().catch(() => {}); }
  }
}
