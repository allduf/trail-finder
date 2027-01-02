// Skiing's runs and Mountain biking's trails, soon enough (alex's iPhone 2027-01-01, recording: opening Skiing showed the map
// 1.5 s after the tap on the icon but the ski runs 3 s after it; Skiing to Mountain biking showed the map in 0.7 s but the
// trails in 2.5 s). Called by scripts/phone-test.mjs: soonCheck({ phone, step, SITE, wait }). About a minute.
//  - Opening in Skiing: its files are asked for before the page's map exists, each of them once, and the runs are drawn.
//  - In Skiing, the Sport menu opening gets the zone's MTB trails ready, drawing none of them in Skiing; picked, they're there
//    within 1 s. With Data Saver on, the menu fetches nothing.
// The data is played by the test: one square with one run, one zone with one trail.
const AT = [50.1, -122.95], UPD = "2027-01-01T00:00:00Z";
const LINE = [50.1, -122.95, 50.101, -122.951, 50.102, -122.952, 50.103, -122.953];

export async function soonCheck({ phone, step, SITE, wait }) {
  const open = async (saver) => {
    const p = await phone(), { page } = p, json = (r, body) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    await page.route("**/data/ski-home/index.json*", (r) => json(r, { builtAt: UPD, regions: [], sources: {}, huts: [], starts: [], parking: [], tile: [1, 1], tiles: { "50_-123": { r: 1, kb: 1, box: [50, -123, 50.9, -122.1] }, "51_-118": { r: 1, kb: 1, box: [51, -118.9, 51.9, -118] } } }));
    await page.route("**/data/ski-home/51_-118.json*", (r) => json(r, { routes: [] }));
    await page.route("**/data/ski-home/50_-123.json*", (r) => json(r, { routes: [{ id: "w1", src: "osm", type: "resort", name: "Test Run", diff: "easy", g: [LINE] }] }));
    await page.route("**/data/mtb-*.json*", (r) => json(r, { v: 1, builtAt: UPD, routes: {}, ways: /mtb-wh\.json/.test(r.request().url()) ? { 11: { tags: { highway: "path", bicycle: "designated", "mtb:scale:imba": "2", name: "Test Trail" }, g: LINE } } : {} }));
    await p.ctx.addInitScript(({ at, saver }) => {
      try { localStorage.setItem("tf:view", JSON.stringify({ lat: at[0], lng: at[1], zoom: 13 })); if (!localStorage.getItem("tf:sport")) localStorage.setItem("tf:sport", '"ski"'); } catch {}
      if (saver) Object.defineProperty(navigator, "connection", { value: { saveData: true, addEventListener() {}, removeEventListener() {} }, configurable: true });
      // Every data file the page asks for, and whether its map was there yet.
      const asked = (window.__asked = []), real = window.fetch;
      window.fetch = function (u) { const m = /\/?((?:data|ca|jp)\/[\w./-]+\.json)/.exec(String((u && u.url) || u)); if (m) asked.push([m[1], !!window.tfLeaflet]); return real.apply(this, arguments); };
    }, { at: AT, saver });
    const load = async () => {
      await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    };
    await load();
    if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(300);
    await page.keyboard.press("Escape").catch(() => {});
    return { ...p, load };
  };
  const runs = (page) => page.waitForFunction(() => window.tfSki && window.tfSki.routes && window.tfSki.routes().some((r) => r.name === "Test Run"), null, { timeout: 20_000 });
  const asked = (page, re) => page.evaluate((s) => window.__asked.filter(([u]) => new RegExp(s).test(u)), re.source);
  const trails = (page) => page.evaluate(() => { let n = 0; window.tfLeaflet.eachLayer((l) => { const o = l.options || {}; if ((o.pane === "allTrails" || (o.renderer && o.renderer.options.pane === "allTrails")) && l.getLatLngs) n++; }); return n; });

  // Did trails show? One look that sees them is enough: when a rating or official square comes in, their lines are taken off and
  // drawn again 60 ms later (allRedo, index.html), and a second look right in between said "no trails" (PR 1622's phone test, 2027-01-02).
  const shown = async (page, looks, ms) => { for (let i = 0; i < looks; i++) { if (await trails(page)) return true; await wait(ms); } return false; };

  const p = await open(false), { page } = p;
  try {
    await step(p, "soon", "Skiing's run files are asked for before anything else at the next opening, once each", async () => {
      await runs(page);
      await p.load();   // the next opening: the squares around the last view are known
      await runs(page);
      for (const f of ["data/huts.json", "data/ski-home/index.json", "ca/w/index.json", "data/ski-hand/index.json", "data/ski-home/50_-123.json"]) {
        const got = (await asked(page, /./)).filter(([u]) => u === f);
        if (!got.length || got[0][1]) throw new Error(`${f} is asked for only once the map's scripts have run`);
        if (got.length > 1) throw new Error(`${f} is asked for ${got.length} times`);
      }
      // The map moved before the app was closed: the next opening asks for the squares where it was left.
      // (moved there again when the phone's location comes in late and opens the map on you: PR 1608's phone test, 2027-01-02)
      await page.waitForFunction(() => {
        const m = window.tfLeaflet, c = m.getCenter(), last = localStorage.getItem("tf:skiLast") || "";
        if (Math.abs(c.lat - 51.4) > 0.05 || Math.abs(c.lng + 118.4) > 0.05) { m.setView([51.4, -118.4], 13, { animate: false }); return false; }
        return /51_-118/.test(last) && !/50_-123/.test(last);
      }, null, { timeout: 8000, polling: 300 })
        .catch(() => { throw new Error("the next opening would ask for the squares where the map was before it moved"); });
      await page.evaluate(([a, b]) => { window.tfLeaflet.setView([a, b], 13, { animate: false }); }, AT);
    }, 200);
    await step(p, "soon", "Skiing to Mountain biking: the trails get ready while the Sport menu is open, and show within 1 s of the tap", async () => {
      if ((await asked(page, /data\/mtb-/)).length) throw new Error("Skiing fetched Mountain biking's trails before the Sport menu opened");
      await page.click("#sportMapBtn");
      await page.waitForFunction(() => window.__asked.some(([u]) => u === "data/mtb-wh.json"), null, { timeout: 3000 }).catch(() => { throw new Error("the Sport menu opened in Skiing doesn't get the zone's trails ready"); });
      await wait(1500);
      if (await trails(page)) throw new Error("Mountain biking's trails are drawn in Skiing");
      const ms = await page.evaluate(() => new Promise((ok) => {
        const t0 = performance.now(), end = setTimeout(() => ok(null), 10_000);
        window.tfLeaflet.on("layeradd", (e) => { const o = e.layer.options || {}; if (o.pane === "allTrails" || (o.renderer && o.renderer.options.pane === "allTrails")) { clearTimeout(end); ok(Math.round(performance.now() - t0)); } });
        document.querySelector("#sportMenu [data-sport=mtb]").click();
      }));
      if (ms == null) throw new Error("no Mountain biking trail showed");
      if (ms > 1000) throw new Error(`the first trail showed ${ms} ms after the tap`);
    }, 200);
  } finally { await p.ctx.close().catch(() => {}); }

  // The file that can't be downloaded while the menu is open is asked for again once Mountain biking is picked.
  const w = await open(false);
  try {
    await step(w, "soon", "A failed download while the Sport menu is open doesn't leave Mountain biking with no trails, official trails or ratings", async () => {
      let failed = 0;
      await w.page.route("**/data/mtb-wh.json*", (r) => (failed++ ? r.fallback() : r.abort()));
      // A square that failed used to count as there, and empty, until the app was closed (code review).
      const asked = { official: 0, ratings: 0 };
      for (const [k, n] of [["official", 2], ["ratings", 1]]) {
        await w.page.route(`**/data/${k}/index.json*`, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ v: n, squares: { "50_-123": 1, "51_-123": 1 } }) }));
        await w.page.route(`**/data/${k}/50_-123.json*`, (r) => (asked[k]++ ? r.fulfill({ contentType: "application/json", body: JSON.stringify({ v: n, lines: [] }) }) : r.abort()));
      }
      await w.page.click("#sportMapBtn");
      await wait(1500);
      if (!failed) throw new Error("the file wasn't asked for");
      await w.page.click("#sportMenu [data-sport=mtb]");
      if (!(await shown(w.page, 40, 250))) throw new Error("no trails in Mountain biking");
      for (const k of Object.keys(asked)) if (asked[k] < 2) throw new Error(`the ${k} square that failed (asked ${asked[k]} times) wasn't asked for again`);
      // And with a signal that stays weak: three quick moves of the map ask for a failed square once, and check no trail again.
      const weak = await w.page.evaluate(async () => {
        const real = window.fetch; let asks = 0, told = 0;
        window.fetch = (u, o) => (/data\/(official|ratings)\/51_-123/.test(String(u)) ? (asks++, Promise.reject(new Error("no signal"))) : real(u, o));
        const b = L.latLngBounds([51.1, -122.9], [51.2, -122.8]);
        window.tfOfficial.onChange(() => told++); window.tfRatings.onChange(() => told++);
        for (let i = 0; i < 3; i++) { await window.tfOfficial.load(b); await window.tfRatings.load(b); }
        window.fetch = real;
        return { asks, told };
      });
      if (weak.asks !== 2 || weak.told) throw new Error(`three moves with a weak signal: asked ${weak.asks} times (2 expected), trails checked again ${weak.told} times`);
    }, 200);
  } finally { await w.ctx.close().catch(() => {}); }

  // Picked at once, while a square of official trails or ratings asked for by the menu is still coming: the trails wait for it,
  // or they'd be sorted without it (a square on its way counted as there already; code review).
  for (const [kind, v] of [["official", 2], ["ratings", 1]]) {
    const o = await open(false);
    try {
      await step(o, "soon", `Mountain biking picked at once waits for the ${kind} square the Sport menu asked for`, async () => {
        let came = 0;
        for (const [k, n] of [["official", 2], ["ratings", 1]]) await o.page.route(`**/data/${k}/index.json*`, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ v: n, squares: k === kind ? { "50_-123": 1 } : {} }) }));
        await o.page.route(`**/data/${kind}/50_-123.json*`, async (r) => { await wait(3000); came = Date.now(); await r.fulfill({ contentType: "application/json", body: JSON.stringify({ v, lines: [] }) }).catch(() => {}); });
        await o.page.route("**/data/ratings/osm.json*", (r) => r.fulfill({ contentType: "application/json", body: '{"v":1,"ways":{}}' }));
        await o.load();
        await wait(6000);   // the page at rest, so nothing else holds the trails back
        await o.page.click("#sportMapBtn");
        await o.page.waitForFunction((u) => window.__asked.some(([x]) => x === u), `data/${kind}/50_-123.json`, { timeout: 5000 });
        await o.page.click("#sportMenu [data-sport=mtb]");
        if (!(await shown(o.page, 120, 50))) throw new Error("no trails in Mountain biking");
        if (!came) throw new Error(`the trails were sorted before the ${kind} square was in`);
      }, 200);
    } finally { await o.ctx.close().catch(() => {}); }
  }

  const q = await open(true);
  try {
    await step(q, "soon", "With Data Saver on, the Sport menu fetches no trails ahead", async () => {
      await q.page.click("#sportMapBtn");
      await wait(1200);
      if ((await asked(q.page, /data\/mtb-/)).length) throw new Error("the Sport menu fetched Mountain biking's trails with Data Saver on");
    }, 200);
  } finally { await q.ctx.close().catch(() => {}); }
}
