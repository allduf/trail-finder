// Weather and clock lines (older findings picked back up 2027-01-01), on the real page. Called by scripts/phone-test.mjs
// with its own helpers: wxClockCheck({ phone, step, SITE, wait, SPORTS }). Each step failed before its fix:
//  - V14 (Skiing list): one place outside Japan in a request of up to 100 took Japan's own weather model away from the
//    others: the snow colours near Hokkaido's north coast, with Sakhalin in view, came from Canada's model.
//  - V15 (Skiing list): the snow key said "middle of 3 models" when fewer of them had answered.
//  - B4 (phone test round 6): radar, clouds and smoke wrote "12:12 pm", the rest of the app "12:50 p.m.". On an iPhone the
//    browser itself writes "12:50 PM": the page here is given that, in whatever browser the test runs.
const HOUR = 3600e3, cors = { "access-control-allow-origin": "*" };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const iso = (ms) => new Date(ms).toISOString().slice(0, 19) + "Z";

export async function wxClockCheck(h) {
  const { phone, step, SITE, wait, SPORTS } = h;
  if (!SPORTS.includes("ski")) return;
  const p = await phone(), { page } = p, asked = [];
  let quiet = "gfs_seamless";   // the model with nothing to say about rain and snow
  await page.route(/api\.open-meteo\.com\/v1\/forecast/, (r) => {
    const u = new URL(r.request().url()), q = (k) => u.searchParams.get(k) || "";
    const la = q("latitude").split(",").map(Number), lo = q("longitude").split(",").map(Number), models = q("models").split(",");
    if (/temperature_2m_max/.test(q("daily"))) {   // the Today card
      const d0 = Math.floor(Date.now() / (24 * HOUR)) * 24 * HOUR - 48 * HOUR, each = (o, keys, n) => { for (const k of keys.split(",")) for (const m of models) o[m ? `${k}_${m}` : k] = Array(n).fill((/max|moisture/.test(k) ? 2 : 1) * (q("elevation") ? 1.5 : 1)); return o; };
      const one = (x, i) => ({ latitude: x, longitude: lo[i], elevation: 500, utc_offset_seconds: 0, timezone: "GMT", hourly: each({ time: Array.from({ length: 144 }, (_, n) => new Date(d0 + n * HOUR).toISOString().slice(0, 16)) }, q("hourly"), 144), daily: each({ time: Array.from({ length: 6 }, (_, n) => new Date(d0 + n * 24 * HOUR).toISOString().slice(0, 10)) }, q("daily").replace(",sunrise,sunset", ""), 6) });
      return r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(la.length > 1 ? la.map(one) : one(la[0], 0)) }).catch(() => {});
    }
    if (!/precipitation,freezing_level_height/.test(q("hourly"))) return r.abort().catch(() => {});
    asked.push({ at: la.map((x, i) => [x, lo[i]]), models });
    const t0 = Math.floor(Date.now() / HOUR) * HOUR - 24 * HOUR, time = Array.from({ length: 97 }, (_, i) => new Date(t0 + i * HOUR).toISOString().slice(0, 16)), hourly = { time };
    for (const m of models) { hourly["precipitation_" + m] = time.map(() => (m === quiet ? null : 1)); hourly["temperature_2m_" + m] = time.map(() => -8); hourly["freezing_level_height_" + m] = time.map(() => (m === "gfs_seamless" ? 0 : null)); }
    return r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(la.map((x, i) => ({ latitude: x, longitude: lo[i], elevation: 500, hourly }))) }).catch(() => {});
  });
  await page.route(/geo\.weather\.gc\.ca\/geomet/, (r) => {
    const u = new URL(r.request().url()), q = (k) => u.searchParams.get(k) || "", lay = q("layer") || q("layers"), now = Date.now();
    if (q("request") === "GetCapabilities") {
      const m6 = Math.floor(now / 360e3) * 360e3, h1 = Math.floor(now / HOUR) * HOUR;
      const t = /RDPS/.test(lay) ? `${iso(h1)}/${iso(h1 + 84 * HOUR)}/PT3H` : /RADAR/.test(lay) ? `${iso(m6 - 3 * HOUR)}/${iso(m6)}/PT6M` : `${iso(h1 - 6 * HOUR)}/${iso(h1 + 72 * HOUR)}/PT1H`;
      return r.fulfill({ status: 200, contentType: "text/xml", headers: cors, body: `<Layer><Dimension name="time" units="ISO8601" default="x">${t}</Dimension><Dimension name="reference_time" units="ISO8601" default="${iso(h1 - 6 * HOUR)}">x</Dimension></Layer>` }).catch(() => {});
    }
    if (q("request") === "GetFeatureInfo") return r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify({ features: [{ properties: { value: 0 } }] }) }).catch(() => {});
    return r.fulfill({ status: 200, contentType: "image/png", headers: cors, body: PNG }).catch(() => {});
  });
  await page.addInitScript(() => {
    for (const k of ["toLocaleTimeString", "toLocaleString"]) { const was = Date.prototype[k]; Date.prototype[k] = function (...a) { return was.apply(this, a).replace(/\s?([ap])\.?m\b\.?/i, (m, x) => ` ${x.toUpperCase()}M`); }; }
    try { localStorage.setItem("tf:sport", JSON.stringify("ski")); localStorage.setItem("tf:map3d", "false"); localStorage.removeItem("tf:snowGrid3"); localStorage.removeItem("tf:snowUse");
    } catch {}
  });
  try {
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(300);
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForFunction(() => window.tfSki && window.tfGround && window.tfGround.skifresh && window.tfWx && window.tfSkiKeyRender, null, { timeout: 30_000 });

    await step(p, "ski", "New snow over Hokkaido's north coast: Japan's own model for Japan, and the key counts the models that answered", async () => {
      asked.length = 0;
      await page.evaluate(() => { if (document.querySelector("#map.is3d")) document.getElementById("btn3d").click(); window.tfLeaflet.setView([45.6, 142.2], 8, { animate: false }); });
      const key = () => page.evaluate(() => { window.tfSkiKeyRender(); const b = [...document.querySelectorAll("#skBars .sk-bar")].find((x) => /New snow, last 24 h/.test(x.textContent)); return b ? b.textContent.replace(/\s+/g, " ") : ""; });
      await page.waitForFunction(() => document.querySelector('.lm-ski .sk-sw[data-k="fresh"]'), null, { timeout: 15_000 });
      await page.evaluate(() => { const b = document.querySelector('.lm-ski .sk-sw[data-k="fresh"]'); if (!b.checked && b.getAttribute("aria-pressed") !== "true" && b.getAttribute("aria-checked") !== "true") b.click(); });
      // The layer's own squares over the strait: painted here, so the step doesn't wait on the flat map's turn.
      await page.evaluate(async () => { const n = 2 ** 8, X = (lon) => Math.floor((lon + 180) / 360 * n), Y = (la) => { const r = la * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n); }; await window.tfGround.skifresh.paint(8, X(142.2), Y(45.6)); });
      let t = "";
      for (let i = 0; i < 40 && !/Weather read/.test(t); i++) { await wait(250); t = await key(); }
      const jp = (await page.evaluate((l) => l.map((a) => a.map(([x, y]) => window.tfSOS(x, y).jp)), asked.map((a) => a.at)));
      const inJp = jp.flat().filter(Boolean).length, out = jp.flat().length - inJp;
      if (!inJp || !out) throw new Error(`the view asked ${inJp} places in Japan and ${out} outside: it needs both`);
      asked.forEach((a, i) => { const n = jp[i].filter(Boolean).length; if (n && !a.models.includes("jma_seamless")) throw new Error(`${n} places in Japan were asked from ${a.models.join(", ")}`); if (n < jp[i].length && a.models.includes("jma_seamless")) throw new Error(`${jp[i].length - n} places outside Japan were asked from Japan's model`); });
      if (!/Estimate: middle of 2 models \(Open-Meteo\)/.test(t)) throw new Error(`2 of the 3 models answered, and the key reads "${t.slice(0, 160)}"`);
    });

    await step(p, "ski", "Radar, clouds, smoke and cards write a time the same way, on a phone that writes PM", async () => {
      const bad = [], ok = /^(?:(?:Today|Sun|Mon|Tue|Wed|Thu|Fri|Sat) \d{1,2}|\d{1,2}:\d\d) [ap]\.m\.$/;
      await page.evaluate(() => { window.tfLeaflet.setView([50.1163, -122.9574], 11, { animate: false }); });
      for (const [btn, slider, when, hour] of [["radarBtn", "", "rdWhen", 3], ["smokeBtn", "smHour", "smWhen", 5], ["cloudBtn", "clHour", "clWhen", 5]]) {
        await page.evaluate((b) => document.getElementById(b).click(), btn);
        const el = await page.waitForFunction(([b, w]) => { const e = document.getElementById(w), s = e && e.closest("div").querySelector("input[type=range]"); return s && +s.max > 5 ? true : null; }, [btn, when], { timeout: 10_000 }).catch(() => null);
        if (!el) { bad.push(`${btn}: its slider never came`); continue; }
        // Moved again until a clock shows: the slider is there before its times are, and goes to the newest when they come.
        const t = await page.waitForFunction(([w, h]) => {
          const e = document.getElementById(w), s = e.closest("div").querySelector("input[type=range]"), x = e.textContent.trim();
          if (/\d/.test(x) && +s.value === h) return x;
          s.value = h; s.dispatchEvent(new Event("input")); return null;
        }, [when, hour], { timeout: 10_000, polling: 200 }).then((x) => x.jsonValue(), () => page.evaluate((w) => document.getElementById(w).textContent.trim(), when));
        if (!ok.test(t)) bad.push(`${btn} reads "${t}"`);
        const cut = await page.evaluate((w) => { const e = document.getElementById(w), a = e.getBoundingClientRect(), b = e.parentElement.getBoundingClientRect(); return e.scrollWidth > e.clientWidth + 1 || a.right > b.right + 1; }, when);
        if (cut) bad.push(`${btn}: "${t}" is cut off`);
        await page.evaluate((b) => document.getElementById(b).click(), btn);
      }
      const saved = await page.evaluate(() => [window.tfWx.savedWhen(Date.UTC(2027, 0, 2, 20, 12)), new Date(2027, 0, 2, 9, 5).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), new Date(2027, 3, 4).toLocaleString("en-CA", { month: "short", day: "numeric" })]);
      if (!/\d [ap]\.m\.$/.test(saved[0])) bad.push(`a card reads "${saved[0]}"`);
      if (saved[1] !== "9:05 a.m.") bad.push(`9:05 reads "${saved[1]}"`);
      if (!/^Apr/.test(saved[2])) bad.push(`a date reads "${saved[2]}"`);
      if (bad.length) throw new Error(bad.join("; "));
    });

    // Found in this change's code review: with a tour saved at Niseko, the card at Whistler named only Canada's models.
    await step(p, "ski", "Today card at Whistler with a tour saved at Niseko: names the weather models of both countries", async () => {
      // Each area its own forecast, all with the same ratings (2027-01-02: Whistler and Sky Pilot had them, and the "twice on
      // screen" check after a step failed every pull request that day).
      await page.evaluate(() => { const bands = [["Alpine", "2 Moderate"], ["Treeline", "2 Moderate"], ["Below treeline", "1 Low"]].map(([name, label]) => ({ name, label, color: "#fff200" })); window.tfSki.avyToday = async (la, lo) => ({ bands, area: `Test area ${la.toFixed(2)}, ${lo.toFixed(2)}`, owner: "Avalanche Canada", url: "https://avalanche.ca/map", when: "" }); });
      await page.evaluate(() => { localStorage.setItem("tf:skiTours", JSON.stringify([{ id: "t1", name: "Test tour", pts: [[42.86, 140.68], [42.87, 140.69]] }])); window.tfLeaflet.setView([50.1163, -122.9574], 11, { animate: false }); window.tfTodaySport.open("ski"); });
      const note = () => page.evaluate(() => { const e = document.querySelector(".tdy[data-sp=ski] .tdy-notes"); return e ? e.textContent.replace(/\s+/g, " ") : ""; });
      await page.waitForFunction(() => /Places in Japan:/.test((document.querySelector(".tdy[data-sp=ski] .tdy-notes") || {}).textContent || ""), null, { timeout: 10_000 }).catch(() => {});
      const t = await note(), [here, far] = t.split("Places in Japan:");
      if (!/Environment Canada/.test(here) || /Japan Meteo/.test(here) || !/Japan Meteo/.test(far || "")) throw new Error(`the card's notes read "${t.slice(-400)}"`);
      const rated = await page.evaluate(() => document.querySelectorAll(".tdy[data-sp=ski] .tdy-avy").length);
      if (rated < 2) throw new Error(`${rated} places show their avalanche ratings: the one here and the saved tour's are both needed`);
      await page.evaluate(() => document.querySelector(".tdy[data-sp=ski] .tdy-notes").scrollIntoView({ block: "end" }));
    });
  } finally { await p.ctx.close().catch(() => {}); }
}
