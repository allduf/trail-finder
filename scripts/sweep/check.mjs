// Freezes found when every sport was timed (2027-01-01, a computer slowed 4 times; rule: nothing over 2 s). Called by
// scripts/phone-test.mjs: sweepCheck({ phone, step, SITE, wait, SPORTS, app }); app(ctx) plays the iPhone app. About 40 s.
//  - Adventure moto and Skiing, 3D in the app: the page stood still 3.4 s looking for what is at 2,600 points through the
//    flat map's trail lines. None of those looks may meet a line any more, and what covers the map is still found.
//  - Hiking, an area with many trails: 2.9 s of cleaning every name of the trail facts again for every trail.
//  - Adventure moto, Fuel & camp: the card waited for its layers.
// Counted or played by the test, so a busy machine can't fail it.
const AT = [50.1, -122.95], UPD = "2027-01-01T00:00:00Z";

export async function sweepCheck({ phone, step, SITE, wait, SPORTS, app }) {
  const open = async (sport, setup, native) => {
    const p = await phone(), { page } = p;
    if (native) await app(p.ctx);
    if (setup) await setup(page);
    await p.ctx.addInitScript(({ at, sport }) => { try { localStorage.setItem("tf:view", JSON.stringify({ lat: at[0], lng: at[1], zoom: 13 })); localStorage.setItem("tf:sport", JSON.stringify(sport)); } catch {} }, { at: AT, sport });
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(300);
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForFunction((s) => document.body.classList.contains("sport-" + s), sport, { timeout: 20_000 });
    return p;
  };

  if (SPORTS.includes("moto")) {
    const p = await open("moto", null, true), { page } = p;
    try {
      await step(p, "sweep", "Fuel & camp shows its card first, then switches its layers on", async () => {
        await page.waitForSelector('#motoPane [data-act="stops"]', { state: "attached", timeout: 15_000 });
        const r = await page.evaluate(async () => {
          const on = () => JSON.parse(localStorage.getItem("tf:motoLayers2") || "[]").includes("camp"), b = document.querySelector('#motoPane [data-act="stops"]');
          if (on()) return { was: true };
          const map = window.tfLeaflet, real = map.addLayer;
          let added = 0;
          map.addLayer = function () { added++; return real.apply(this, arguments); };
          b.click();
          const now = { card: !document.getElementById("mtNear").hidden, layers: added };
          for (let i = 0; i < 100 && !added; i++) await new Promise((ok) => setTimeout(ok, 100));
          map.addLayer = real;
          b.click();
          return { ...now, then: added };
        });
        if (r.was) throw new Error("campsites were on before the tap: nothing to check");
        if (!r.card) throw new Error("the card isn't there right after the tap");
        if (r.layers) throw new Error("the tap switches the layers on before its card can show");
        if (!r.then) throw new Error("the layers never came on");
      }, 200);
      await step(p, "sweep", "3D in the app: the page doesn't look through the flat map's lines to find its own buttons", async () => {
        const r = await page.evaluate(async () => {
          const map = window.tfLeaflet, L = window.L, c = map.getCenter(), box = map.getContainer().getBoundingClientRect();
          L.polygon([[c.lat - 1, c.lng - 1], [c.lat - 1, c.lng + 1], [c.lat + 1, c.lng + 1], [c.lat + 1, c.lng - 1]], { renderer: L.svg(), fillOpacity: 0.01 }).addTo(map);   // a line of the map's own everywhere
          const at = () => document.elementFromPoint(box.left + box.width / 2, box.top + box.height * 0.3);
          const before = (at() || {}).tagName, real = Document.prototype.elementFromPoint;
          let looks = 0, lines = 0;
          Document.prototype.elementFromPoint = function (x, y) { const e = real.call(this, x, y); looks++; if (e && e.tagName === "path" && e.closest(".leaflet-pane")) lines++; return e; };
          document.getElementById("btn3d").click();
          for (let i = 0; i < 300 && !document.documentElement.classList.contains("tf-under"); i++) await new Promise((ok) => setTimeout(ok, 100));
          Document.prototype.elementFromPoint = real;
          const o = window.__tm.opens.at(-1), g = o && o.under ? JSON.parse(o.under) : null, b = document.getElementById("btn3d").getBoundingClientRect();
          const cell = (x, y) => g && g.m[Math.floor(y / g.s) * g.c + Math.floor(x / g.s)];
          return { before, looks, lines, button: cell(b.left + b.width / 2, b.top + b.height / 2), map: cell(box.left + box.width / 2, box.top + box.height * 0.3), left: map.getContainer().hasAttribute("data-grid") };
        });
        if (r.before !== "path") throw new Error(`the test's own line isn't on the map (${r.before})`);
        if (r.looks < 1000) throw new Error(`native 3D didn't look for the page's buttons (${r.looks} looks)`);
        if (r.lines) throw new Error(`${r.lines} of ${r.looks} looks went through the flat map's lines`);
        if (r.button !== "0" || r.map !== "1") throw new Error(`the phone's map is told the 3D button is ${r.button === "0" ? "a button" : "map"} and the map is ${r.map === "1" ? "map" : "a button"}`);
        if (r.left) throw new Error("the flat map stays marked as hidden");
      }, 200);
    } finally { await p.ctx.close().catch(() => {}); }
  }

  if (SPORTS.includes("hike")) {
    const N = 400, E = 3000, json = (r, body) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
    const way = (i) => { const a = 50.06 + (i % 20) * 0.004, o = -123 + Math.floor(i / 20) * 0.005; return { id: 9100000 + i, t: { highway: "path", foot: "designated", name: `Test Walk ${i}` }, g: [[a, o], [a + 0.001, o + 0.001], [a + 0.002, o + 0.001]], k: [] }; };
    const p = await open("hike", async (page) => {
      await page.route("**/data/hike-wh.json*", (r) => json(r, { v: 1, rules: 8, builtAt: UPD, at: Date.parse(UPD), box: [49.9, -123.3, 50.4, -122.6], w: Array.from({ length: N }, (_, i) => way(i)), r: [], pk: [] }));
      await page.route("**/data/trail-info.json*", (r) => json(r, { src: { t: { name: "Test Park", url: "https://bcparks.ca/", c: AT, r: 30000 } },
        // the same name twice: the one near the trail counts, and the first of those
        hikes: [{ s: "t", n: ["Test Walk 7"], c: [60, -130], r: 1000, level: "Easy", text: "" }, { s: "t", n: ["Other", "The Test-Walk 7"], level: "Easy", text: "" }, { s: "t", n: ["Other", "Test  walk, 7"], level: "Moderate to difficult", text: "" },
          { s: "t", n: ["Test Walk 7"], level: "Easy", text: "" }, ...Array.from({ length: E }, (_, i) => ({ s: "t", n: [`Somewhere else ${i}`], level: "Easy", text: "" }))] }));
      // How many names are cleaned (hike.js's fold is the only one that swaps this pattern)
      await page.addInitScript(() => { const real = String.prototype.replace; window.__folds = 0; String.prototype.replace = function (a, b) { if (a instanceof RegExp && a.source === "[^a-z0-9]+" && b === " ") window.__folds++; return real.call(this, a, b); }; });
    });
    try {
      await step(p, "sweep", "Hiking, many trails at once: the trail facts' names are read once, and the park's own grade still wins", async () => {
        const seven = () => p.page.evaluate(() => { const h = window.tfHike.hikesNear([50.088, -123], 60000).find((x) => x.name === "Test Walk 7"); return h ? { g: h.g, by: h.gFrom && h.gFrom.by, n: window.tfHike.hikesNear([50.088, -123], 60000).length } : null; });
        let h = null;
        for (let i = 0; i < 80 && !(h && h.by); i++) { h = await seven().catch(() => null); await wait(250); }
        if (!h) throw new Error("the test's trails aren't there");
        if (h.g !== 3 || h.by !== "Test Park") throw new Error(`the park's grade isn't the trail's: ${JSON.stringify(h)}`);
        const folds = await p.page.evaluate(() => window.__folds);
        if (folds > 50_000) throw new Error(`${folds} names cleaned for ${N} trails and ${E} trail facts`);
      }, 200);
    } finally { await p.ctx.close().catch(() => {}); }
  }
}
