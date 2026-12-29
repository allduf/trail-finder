// Deep phone test, round 6 (alex's Friday burn, 2026-12-25): the checks that need the real page.
// Called by scripts/phone-test.mjs with its own helpers: phone6Check({ phone, step, SITE, wait, SPORTS }).
// What the test found on the live site at iPhone size, each step below failing before its fix:
//  - Adventure moto: a tap on the map from the Map tab filled the spot's card below the screen (only its title showed at
//    the very bottom): the tab opened after the scroll and put the panel back at its top.
//  - Sun and shade: its time bar sat over the Layers sheet's title and close button, and on an iPhone over the Sport, Layers
//    and 3D buttons (its top left out the status bar).
//  - MTB: an unnamed BMX track's card read "BMX track" twice, and My trails read "empty" then "Empty. Open a trail...".
//  - Skiing: Layers still had the old brown dot for huts (the map shows the house pin) and a snowmobile pin bigger than
//    its row; the snow key named its source but not when it was read; the empty key pointed at buttons that moved.
//  - Japan: a Niseko lift's box said the resort publishes no lift status, while the resort's card listed it; the key's
//    "Lift status loading" never ended where no resort near has a live report (Niseko, Canmore).
//  - Japan: Default layers turned off Snow depth and Camper stops, both on at first open.
//  - Cabin and bike trips said "the brown dots", for pins (scripts/wording-check.mjs now fails on that).
//  - Every sport (found by the Fishing thread, 2026-12-26): a card brought to the top of the phone's sheet sat under
//    the sheet's 22 px handle, so its Share and close buttons looked cut.
// (An uphill route's old status date, shown twice, is checked in phone-test.mjs's own Uphill routes step.)

export async function phone6Check(h) {
  const { phone, step, SITE, wait, SPORTS } = h;
  const json = (r, body) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
  async function open(sport, setup) {
    const p = await phone(), { page } = p;
    if (setup) await setup(page);
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(500);
    await page.keyboard.press("Escape").catch(() => {});
    await page.evaluate((s) => { const el = document.getElementById("sport"); el.value = s; el.dispatchEvent(new Event("change")); }, sport);
    await page.waitForFunction((s) => document.body.classList.contains("sport-" + s) || s === "mtb", sport, { timeout: 15_000 });
    return p;
  }
  const layers = (page, on) => page.evaluate((on) => { const m = document.getElementById("layersMenu"); if (m.hidden === on) document.getElementById("layersBtn").click(); }, on);

  if (SPORTS.includes("moto")) {
    const p = await open("moto"), { page } = p;
    try {
      await step(p, "moto", "A map tap from the Map tab brings the spot's card into view", async () => {
        await page.waitForFunction(() => window.tfMoto && document.querySelector(".mt-mapkey"), null, { timeout: 15_000 });
        await page.locator("#tabbar [data-nav=map]").click({ timeout: 8000 });
        await wait(700);
        const at = await page.evaluate(() => { const b = window.tfLeaflet.getContainer().getBoundingClientRect(); return { x: b.left + b.width / 2, y: 330 }; });
        await page.touchscreen.tap(at.x, at.y);
        await page.waitForFunction(() => { const c = document.getElementById("mtSpot"); return c && !c.hidden; }, null, { timeout: 8000 });
        await wait(1500);
        const r = await page.evaluate(() => ({ top: Math.round(document.getElementById("mtSpot").getBoundingClientRect().top), bar: Math.round(document.getElementById("tabbar").getBoundingClientRect().top) }));
        if (r.top > r.bar - 200) throw new Error(`the spot's card is below the screen: its top is at y=${r.top}, the tabs at ${r.bar}`);
      });
    } finally { await p.ctx.close().catch(() => {}); }
  }

  if (SPORTS.includes("mtb")) {
    // One BMX track with no name, in the middle of the map.
    const p = await open("mtb", (page) => page.route("**/ca/bike-parks.json", (r) => json(r, { v: 1, builtAt: new Date().toISOString(), places: [{ id: "n9200001", k: "pump", sub: "bmx", c: [50.2, -122.5], t: {}, p: "bc" }] }))), { page } = p;
    try {
      await step(p, "mtb", "An unnamed bike place says its kind once, an empty folder says so once", async () => {
        await page.evaluate(() => { window.tfLeaflet.setView([50.2, -122.5], 13, { animate: false }); });
        const got = await page.waitForFunction(() => { let m = null; window.tfLeaflet.eachLayer((l) => { if (l.options && l.options.pane === "bikeParks" && /BMX/.test(l.options.title || "")) m = l; }); if (!m) return null; m.fire("click"); const t = document.querySelector(".bp-pop"); return t ? { title: m.options.title, text: t.innerText } : null; }, null, { timeout: 15_000 }).then((x) => x.jsonValue());
        for (const [k, t] of Object.entries(got)) if ((t.match(/BMX track/g) || []).length !== 1) throw new Error(`the ${k} of an unnamed BMX track reads "${t.replace(/\s+/g, " ").slice(0, 100)}"`);
        const f = await page.evaluate(() => { document.querySelector("#tabbar [data-nav=saved]").click(); return [...document.querySelectorAll("#panel details")].filter((d) => d.querySelector(".fname")).map((d) => d.textContent.replace(/\s+/g, " ").trim()); });
        if (!f.length) throw new Error("no trail folders on the Saved tab");
        const two = f.find((t) => (t.match(/empty/gi) || []).length > 1);
        if (two) throw new Error(`a folder says it's empty twice: "${two.slice(0, 80)}"`);
      });
      await step(p, "mtb", "Sun and shade's bar never covers the Layers sheet", async () => {
        await layers(page, true);
        await page.locator("#shadeBtn").click({ timeout: 8000 });
        await page.waitForSelector("#sunBar:not([hidden])", { state: "attached", timeout: 8000 });
        const top = () => page.evaluate(() => { const b = document.getElementById("lmClose").getBoundingClientRect(), e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!e && !!e.closest("#lmClose"); });
        if (!(await top())) throw new Error("the Layers sheet's close button is under the sun and shade bar");
        await page.locator("#lmClose").click({ timeout: 5000 });
        if (!(await page.locator("#sunBar").isVisible())) throw new Error("the sun and shade bar didn't come back once Layers closed");
      });
    } finally { await p.ctx.close().catch(() => {}); }
  }

  if (SPORTS.includes("ski")) {
    const hours = Array.from({ length: 97 }, (_, i) => new Date(Date.now() + (i - 24) * 3600e3).toISOString().slice(0, 13) + ":00");
    const p = await open("ski", (page) => page.route(/api\.open-meteo\.com\/v1\/forecast\?.*past_hours=24/, (r) => {
      const n = new URL(r.request().url()).searchParams.get("latitude").split(",").length, H = { time: hours };
      for (const m of ["gem_seamless", "ecmwf_ifs025", "gfs_seamless"]) for (const [k, v] of [["precipitation", 1], ["freezing_level_height", 500], ["temperature_2m", -5]]) H[`${k}_${m}`] = hours.map(() => v);
      return json(r, Array.from({ length: n }, () => ({ elevation: 1000, hourly: H })));
    })), { page } = p;
    try {
      await step(p, "ski", "Layers: huts and snowmobile clubs have their pin's icon, in line; the snow key says when it was read", async () => {
        await page.waitForFunction(() => document.querySelector('.lm-ski .sk-sw[data-k="hut"]'), null, { timeout: 15_000 });
        await layers(page, true);
        const ic = await page.evaluate(() => ["hut", "club"].map((k) => { const i = document.querySelector(`.lm-ski .sk-sw[data-k="${k}"]`).closest("label").querySelector(".sk-lic"), s = i.querySelector("svg"), a = i.getBoundingClientRect(), b = s && s.getBoundingClientRect(); return { k, svg: !!s, round: getComputedStyle(i).borderRadius === "50%", out: !!i.querySelector(".tf-pin") || !!b && (b.width > a.width || b.height > a.height) }; }));
        for (const x of ic) if (!x.svg || x.round || x.out) throw new Error(`the ${x.k} row's icon is off: ${JSON.stringify(x)}`);
        await page.evaluate(() => document.querySelector('.lm-ski .sk-sw[data-k="fresh"]').click());
        await layers(page, false);
        const key = () => page.evaluate(() => { const e = document.querySelector("#skBars [data-snow-read]"); return e ? e.textContent.trim() : ""; });
        await page.waitForSelector("#skBars [data-snow-read]", { timeout: 15_000 }).catch(() => {});
        const t = await key();
        if (!/^Weather read \w{3}\.? \d+, \d+(:\d\d)?\s?[ap]\.?m\.?$/i.test(t)) throw new Error(`the New snow key says when it was read as "${t}"`);
        const empty = await page.evaluate(() => (document.getElementById("skKeyList") || {}).textContent || "");
        if (/buttons in the panel/.test(empty)) throw new Error("the empty key sends people to buttons in the panel (the switches are in Layers)");
      });
    } finally { await p.ctx.close().catch(() => {}); }
    const q = await open("ski", (page) => page.route(/\/functions\/v1\/[^/]*lift/, () => {})), { page: jp } = q;   // the live status never answers
    try {
      await step(q, "ski", "Japan: a lift points at its resort's own status, and the key never stays on loading", async () => {
        await jp.waitForFunction(() => window.tfLifts && window.tfJpResorts && window.tfSkiKeyRender, null, { timeout: 15_000 });
        const r = await jp.evaluate(async () => {
          window.tfLeaflet.setView([42.86, 140.7], 13, { animate: false });
          await window.tfLifts.add({ resorts: { "jp:t": { name: "Niseko United", lat: 42.86, lon: 140.7 } }, lifts: [{ id: "t1", r: "jp:t", n: "Ace Test Lift", k: "chair_lift", g: [[42.86, 140.7], [42.865, 140.69]], len: 900, lo: 300, hi: 500 }] });
          await window.tfLifts.open("Ace Test Lift");
          for (let i = 0; i < 40 && !["jpSnowBtn", "skiCamperBtn"].every((k) => { const b = document.getElementById(k); return b && !b.hidden; }); i++) await new Promise((r) => setTimeout(r, 200));
          const box = document.querySelector("dialog.lf-dlg"), said = box.innerText; box.close();
          window.tfSkiKeyRender();
          const shown = window.tfLayersDefault.switches().map((x) => x.id);
          return { said, seen: shown.includes("jpSnowBtn") && shown.includes("skiCamperBtn"), off: window.tfLayersDefault.diff(), key: (document.getElementById("skKeyList") || {}).textContent || "" };
        });
        if (/doesn't publish/.test(r.said) || !/resort's own card/.test(r.said)) throw new Error(`a Niseko lift's box says "${r.said.replace(/\s+/g, " ").slice(0, 160)}"`);
        if (!r.seen) throw new Error("Layers has no Snow depth and Camper stops switches in Japan");
        if (r.off.length) throw new Error(`Default layers would change a new device's layers in Japan: ${r.off.join(", ")}`);
        if (!/Lift open/.test(r.key)) throw new Error("the key has no lifts part");
        if (/No live lift report/.test(r.key)) throw new Error("the key says no live report near here, over a resort whose card lists its lifts");
        if (/Lift status loading/.test(r.key)) throw new Error("the key says the lift status is loading where no resort has one");
      });
    } finally { await q.ctx.close().catch(() => {}); }
  }

  // Forest roads and Logging areas drew colours no Key explained outside MTB (Adventure moto opens with Forest roads on).
  for (const [sport, btn, box] of [["hike", ".hk-keybtn", ".hk-keybox"], ["moto", ".mt-keybtn", ".mt-keybox"], ["fish", ".fs-keybtn", ".fs-keybox"], ["hunt", ".hn-keybtn", ".hn-keybox"], ["ski", ".sk-key > summary", "#skKeyList"]]) {
    if (!SPORTS.includes(sport)) continue;
    const p = await open(sport), { page } = p;
    try {
      await step(p, sport, "The Key explains Forest roads and Logging areas while they're on", async () => {
        await page.waitForSelector(btn, { state: "attached", timeout: 15_000 });
        const set = (on) => page.evaluate((on) => ["roadsBtn", "areasBtn"].forEach((id) => { const b = document.getElementById(id); if ((b.getAttribute("aria-pressed") === "true") !== on) b.click(); }), on);
        const read = () => page.evaluate((box) => [...document.querySelectorAll(`${box} details[data-k]`)].map((d) => ({ k: d.dataset.k, n: d.querySelectorAll("ul li").length })), box);
        await set(false);
        await page.locator("#tabbar [data-nav=map]").click({ timeout: 8000 });
        await page.locator(btn).click({ timeout: 8000 });
        if ((await read()).some((x) => /Forest roads|Logging areas/.test(x.k))) throw new Error("the Key explains a layer that is off");
        await set(true);   // the Key is open: it follows
        const on = await read();
        for (const k of ["Forest roads", "Road features (zoom in)", "Logging areas"]) if (on.filter((x) => x.k === k && x.n > 1).length !== 1) throw new Error(`the Key has no "${k}" part: ${JSON.stringify(on)}`);
        const r = await page.evaluate((box) => { const b = document.querySelector(box), d = b.querySelector('details[data-k="Forest roads"]'); d.open = true; d.scrollIntoView({ block: "nearest" });
          const i = d.querySelector("li i").getBoundingClientRect(), w = b.getBoundingClientRect(), wide = [...d.querySelectorAll("li")].some((x) => x.getBoundingClientRect().right > w.right + 1); return { iw: Math.round(i.width), ih: Math.round(i.height), wide }; }, box);
        if (r.iw < 20 || r.ih > 8 || r.wide) throw new Error(`the Key's Forest roads part is off: ${JSON.stringify(r)}`);
      });
    } finally { await p.ctx.close().catch(() => {}); }
  }

  // A card opened from the map sits just under what stays at the sheet's top (the handle, or a page's title bar), not
  // behind it. MTB's trail card has its own title row: scripts/mtb5/card-check.mjs.
  const CARDS = { ski: "skSpot", hike: "hkSnow", moto: "mtSpot", fish: "fsSpot", hunt: "hnSpot" };
  for (const [sport, id] of Object.entries(CARDS)) {
    if (!SPORTS.includes(sport)) continue;
    const p = await open(sport), { page } = p;
    try {
      await step(p, sport, "A card opened on the map isn't cut by the sheet's handle", async () => {
        await page.waitForFunction(({ id, ski }) => document.getElementById(id) && window.tfPanelScrollTo && (!ski || window.tfSkiSpot), { id, ski: sport === "ski" }, { timeout: 15_000 });
        await page.locator("#tabbar [data-nav=map]").click({ timeout: 8000 });
        await wait(700);
        if (sport === "ski") await page.evaluate(() => { const c = window.tfLeaflet.getCenter(); window.tfSkiSpot(c.lat, c.lng); });
        else if (sport === "hike") await page.evaluate(() => document.getElementById("hkNow").click());
        else await page.touchscreen.tap(await page.evaluate(() => { const b = window.tfLeaflet.getContainer().getBoundingClientRect(); return b.left + b.width / 2; }), 330);
        await page.waitForFunction((id) => !document.getElementById(id).hidden, id, { timeout: 8000 });
        await wait(1500);
        const r = await page.evaluate((id) => {
          const P = document.getElementById("panel"), top = P.getBoundingClientRect().top, bar = Math.max(...["sheetToggle", "navBar"].map((x) => document.getElementById(x).offsetHeight));
          return { card: Math.round(document.getElementById(id).getBoundingClientRect().top - top), bar, end: P.scrollTop >= P.scrollHeight - P.clientHeight - 1 };
        }, id);
        if (!r.bar) throw new Error("the sheet has no handle or title bar");
        if (r.card < r.bar) throw new Error(`the card's top ${r.bar - r.card} px are under the sheet's ${r.bar} px handle`);
        if (r.card > r.bar + 16 && !r.end) throw new Error(`the card sits ${r.card - r.bar} px below the sheet's handle`);
      });
    } finally { await p.ctx.close().catch(() => {}); }
  }
}
