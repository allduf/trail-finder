// First Nation land in every sport (alex 2026-12-30: "Can we show the First Nation land too", "In all the other sports too
// actually", "put it by default in fiishing too"). Called by scripts/phone-test.mjs: fnLandCheck({ phone, step, SITE, wait, SPORTS }).
// One page for every step, the outlines played by the test (a made-up square reserve in the files' own packing), so it is
// quick: about half a minute.
//  - One switch "First Nation land" under "Show on the map", the same in Fishing, Adventure moto, Skiing, MTB and Hiking:
//    on from the start in Fishing and Adventure moto, off in the others, each sport keeping its own choice.
//  - Hunting keeps its own row (Boundaries), so the shared one is hidden there; and it is not offered over Japan.
//  - A sport where it is off fetches nothing for it (no script, no outlines): no sport opens slower.
//  - Adventure moto draws reserves once, in the one violet, not a second time in its own purple.
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fnLand } from "../fn-land.mjs";

const VIOLET = "#7048e8", UPD = "2026-12-30T00:00:00.000Z";
const sq = (lat, lon) => ({ b: [lat - 0.05, lon - 0.05, lat + 0.05, lon + 0.05], g: [[Math.round((lat - 0.05) * 1e4), Math.round((lon - 0.05) * 1e4), 1000, 0, 0, 1000, -1000, 0]] });
const AT = [50.32, -122.72];
// Two parcels, the small one first (about 20 m): zoomed out it thins away, and must not take the big one with it.
const BIG = sq(...AT), TINY = [Math.round((AT[0] + 0.2) * 1e4), Math.round((AT[1] + 0.2) * 1e4), 2, 0, 0, 2, -2, 0];
const RESERVE = { k: "reserve", n: "Test Reserve 1", b: BIG.b, g: [TINY, BIG.g[0]] };

export async function fnLandCheck(h) {
  const { phone, step, SITE, wait, SPORTS } = h;
  const sports = ["fish", "moto", "ski", "mtb", "hike", "hunt"].filter((s) => SPORTS.includes(s));
  if (!sports.length) return;
  const S = "fnland", p = await phone(), page = p.page, asked = [];
  const json = (r, body) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
  try {
    await page.route("**/data/hunting/fn-*.json*", (r) => { asked.push("outlines"); return json(r, { updated: UPD, areas: /fn-bc\.json/.test(r.request().url()) ? [RESERVE] : [] }); });
    await page.route("**/data/hunting/areas.json*", (r) => json(r, { updated: UPD, areas: [RESERVE] }));
    page.on("request", (q) => { if (/\/fn-land\.js/.test(q.url())) asked.push("script"); });
    await page.addInitScript(([lat, lng]) => { try { localStorage.setItem("tf:view", JSON.stringify({ lat, lng, zoom: 11 })); } catch {} }, AT);
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(300);
    await page.keyboard.press("Escape").catch(() => {});
    const go = async (sp) => {
      await page.evaluate((s) => { const el = document.getElementById("sport"); if (el.value !== s) { el.value = s; el.dispatchEvent(new Event("change")); } }, sp);
      await page.waitForFunction((s) => document.getElementById("sport").value === s && window.tfLeaflet && window.tfFnLand && window.tfFnLand.on, sp, { timeout: 20_000 });
      await page.evaluate(([a, b]) => { window.tfLeaflet.setView([a, b], 11, { animate: false }); }, AT);
      await wait(150);
      // The switch follows the sport a moment later: read sooner, on a slow machine, it still was the last sport's ("the
      // switch came back on by itself", PR 1595, 2027-01-01).
      await page.waitForFunction((s) => { const b = document.getElementById("fnLandBtn"); return b.hidden === (s === "hunt") && b.getAttribute("aria-pressed") === String(window.tfFnLand.on()); }, sp, { timeout: 10_000 })
        .catch(() => { throw new Error(`the switch doesn't follow the sport (${sp})`); });
    };
    const btn = () => page.evaluate(() => { const b = document.getElementById("fnLandBtn"); return b ? { hidden: b.hidden, on: b.getAttribute("aria-pressed") === "true", text: b.innerText.replace(/\s+/g, " ").trim(), list: !!b.closest(".lm-overlays") } : null; });
    const drawn = (c) => page.evaluate((col) => { let n = 0; window.tfLeaflet.eachLayer((l) => { if (l.options && l.options.color === col && l.getLatLngs) n++; }); return n; }, c || VIOLET);
    const waitDrawn = (why) => page.waitForFunction((col) => { let n = 0; window.tfLeaflet.eachLayer((l) => { if (l.options && l.options.color === col && l.getLatLngs) n++; }); return n > 0; }, VIOLET, { timeout: 20_000 }).catch(() => { throw new Error(why); });
    const key = () => page.evaluate(() => { const d = document.createElement("div"); d.innerHTML = window.tfKeyShared ? window.tfKeyShared() : ""; return d.textContent.replace(/\s+/g, " "); });
    const tap = async () => { await page.evaluate(() => document.getElementById("fnLandBtn").click()); await wait(200); };
    const KEY = /First Nation land\s*Reserve or Metis settlement: ask before you go in/;

    for (const sp of sports.filter((s) => s === "ski" || s === "mtb" || s === "hike")) {
      await step(p, S, `First Nation land: ${sp} has the switch, off from the start, and fetches nothing until it is tapped`, async () => {
        asked.length = 0;
        await go(sp);
        const b = await btn();
        if (!b || b.hidden || !b.list) throw new Error("no First Nation land switch under Show on the map");
        if (b.text.indexOf("First Nation land") !== 0 && !/^\S* ?First Nation land/.test(b.text)) throw new Error(`the switch reads "${b.text}"`);
        if (b.on) throw new Error("the switch is on from the start");
        await wait(400);
        if (asked.length) throw new Error(`with the switch off, the page still fetched its ${[...new Set(asked)].join(" and ")}`);
        if (KEY.test(await key())) throw new Error("the Key has a First Nation land line with the switch off");
        await tap();
        await waitDrawn("the reserve isn't drawn after the switch is tapped on");
        if (!KEY.test(await key())) throw new Error("the Key has no First Nation land line with the switch on");
        await tap();
        if (await drawn()) throw new Error("the reserve is still drawn after the switch is tapped off");
      }, 200);
    }
    for (const sp of sports.filter((s) => s === "fish" || s === "moto")) {
      await step(p, S, `First Nation land: ${sp} has the switch on from the start and draws the reserve by itself`, async () => {
        await go(sp);
        const b = await btn();
        if (!b || b.hidden || !b.list) throw new Error("no First Nation land switch under Show on the map");
        if (!b.on) throw new Error("the switch is off from the start");
        await waitDrawn("the reserve isn't drawn by itself");
        if (!KEY.test(await key())) throw new Error("the Key has no First Nation land line");
        // Each sport keeps its own choice: off here must not switch it off in the other sport that starts with it on.
        await tap();
        if (await drawn()) throw new Error("the reserve is still drawn after the switch is tapped off");
        const other = sp === "fish" ? "moto" : "fish";
        if (sports.includes(other)) { await go(other); if (!(await btn()).on) throw new Error(`switching it off in ${sp} switched it off in ${other} too`); await go(sp); }
        if ((await btn()).on) throw new Error("the switch came back on by itself");
        await tap();
        await waitDrawn("the reserve didn't come back when switched on again");
      }, 200);
    }
    if (sports.includes("moto")) {
      await step(p, S, "First Nation land: Adventure moto draws a reserve once, in the one violet", async () => {
        await go("moto");
        await page.evaluate(() => { const i = [...document.querySelectorAll("#layersMenu .lm-moto input, #layersMenu input")].find((x) => /^Restricted riding areas/.test((x.closest("label") || x).innerText || "")); if (i && !i.checked) i.click(); });
        await waitDrawn("the reserve isn't drawn in Adventure moto");
        await wait(1500);
        const purple = await drawn("#9c36b5");
        if (purple) throw new Error(`Adventure moto still draws the reserve itself in its own purple (${purple}) under the violet one`);
        // Code review: with the shared switch off, Restricted riding areas must still mark the reserve, as before.
        await tap();
        await page.waitForFunction(() => { let n = 0; window.tfLeaflet.eachLayer((l) => { if (l.options && l.options.color === "#9c36b5" && l.getLatLngs) n++; }); return n > 0; }, null, { timeout: 10_000 })
          .catch(() => { throw new Error("with First Nation land off, Restricted riding areas no longer marks the reserve at all"); });
        await tap();
        await page.waitForFunction(() => { let n = 0; window.tfLeaflet.eachLayer((l) => { if (l.options && l.options.color === "#9c36b5" && l.getLatLngs) n++; }); return n === 0; }, null, { timeout: 10_000 })
          .catch(() => { throw new Error("with First Nation land back on, the reserve is drawn twice"); });
      }, 200);
    }
    if (sports.includes("hunt")) {
      await step(p, S, "First Nation land: Hunting keeps its own row, the shared switch is hidden there", async () => {
        await go("hunt");
        const b = await btn();
        if (!b.hidden) throw new Error("Hunting shows the shared switch next to its own First Nation land row");
        if (KEY.test(await key())) throw new Error("Hunting's Key gets the shared First Nation land line on top of its own");
      }, 200);
    }
    if (sports.includes("ski")) {
      await step(p, S, "First Nation land: the switch is not offered over Japan", async () => {
        await go("ski");
        await page.evaluate(() => { window.tfLeaflet.setView([42.86, 140.7], 11, { animate: false }); });
        await page.waitForFunction(() => document.getElementById("fnLandBtn").hidden, null, { timeout: 10_000 }).catch(() => { throw new Error("the switch still shows over Niseko"); });
        if (KEY.test(await key())) throw new Error("the Key keeps its First Nation land line over Japan");
        await page.evaluate(([a, b]) => { window.tfLeaflet.setView([a, b], 11, { animate: false }); }, AT);
        await page.waitForFunction(() => !document.getElementById("fnLandBtn").hidden, null, { timeout: 10_000 }).catch(() => { throw new Error("the switch didn't come back over Canada"); });
      }, 200);
    }
  } finally { await p.ctx.close().catch(() => {}); }

  // Code review: with Data Saver on, Fishing showed the switch on over an empty map, and the first tap switched it off.
  if (sports.includes("fish")) {
    const q = await phone(), pg = q.page;
    try {
      let got = 0;
      await pg.route("**/data/hunting/fn-*.json*", (r) => { got++; return json(r, { updated: UPD, areas: /fn-bc\.json/.test(r.request().url()) ? [RESERVE] : [] }); });
      await pg.addInitScript(([lat, lng]) => { try { localStorage.setItem("tf:view", JSON.stringify({ lat, lng, zoom: 11 })); localStorage.setItem("tf:sport", JSON.stringify("fish")); Object.defineProperty(navigator, "connection", { value: { saveData: true, addEventListener() {}, removeEventListener() {} }, configurable: true }); } catch {} }, AT);
      await step(q, S, "First Nation land: with Data Saver nothing is fetched until a tap, the row says so, and that tap shows it", async () => {
        await pg.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await pg.waitForSelector("#sportMapBtn", { timeout: 30_000 });
        if (await pg.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(300);
        await pg.waitForFunction(() => document.getElementById("sport").value === "fish" && window.tfLeaflet && window.tfFnLand && window.tfFnLand.on, null, { timeout: 20_000 });
        await pg.evaluate(([a, b]) => { window.tfLeaflet.setView([a, b], 11, { animate: false }); }, AT);
        await wait(6500);   // past the moment the outlines are fetched by themselves without Data Saver
        if (got) throw new Error("the outlines were fetched with Data Saver on, before any tap");
        const row = await pg.evaluate(() => { const b = document.getElementById("fnLandBtn"); return { on: b.getAttribute("aria-pressed") === "true", text: b.innerText.replace(/\s+/g, " ").trim() }; });
        if (!row.on || !/Data Saver is on: tap to show it/.test(row.text)) throw new Error(`the row reads "${row.text}", ${row.on ? "on" : "off"}: it doesn't say why nothing shows`);
        await pg.evaluate(() => document.getElementById("fnLandBtn").click());
        await pg.waitForFunction((col) => { let n = 0; window.tfLeaflet.eachLayer((l) => { if (l.options && l.options.color === col && l.getLatLngs) n++; }); return n > 0; }, VIOLET, { timeout: 20_000 })
          .catch(() => { throw new Error("the tap didn't show the reserve"); });
        if (!(await pg.evaluate(() => document.getElementById("fnLandBtn").getAttribute("aria-pressed") === "true"))) throw new Error("the tap switched the row off");
        if (/Data Saver/.test(await pg.evaluate(() => document.getElementById("fnLandBtn").innerText))) throw new Error("the Data Saver note stays once the land is shown");
      }, 200);
    } finally { await q.ctx.close().catch(() => {}); }
  }

  // Code review: the files gave the Yukon's settlement land and the Northwest Territories' land claim lands as
  // "reserve", so the layer would have called them reserves (Hunting bug hunt F7 again). No page needed.
  {
    let note = "";
    try {
      const dir = mkdtempSync(join(tmpdir(), "fnland-")) + "/";
      const a = (k, n) => ({ k, n, ...sq(60.9, -135.4) });
      writeFileSync(dir + "areas.json", JSON.stringify({ areas: [a("reserve", "Test 1"), { ...a("metis", "Test Settlement"), p: "ab" }, a("park", "Test Park")] }));
      writeFileSync(dir + "areas-yt.json", JSON.stringify({ areas: [a("reserve", "Test First Nation"), a("reserve", "Test Indian Reserve No. 2")] }));
      writeFileSync(dir + "areas-nt.json", JSON.stringify({ areas: [a("reserve", "Test Lands"), a("reserve", "Test River Reserve No. 1")] }));
      const n = fnLand(dir, UPD);
      const names = (pv) => (existsSync(`${dir}fn-${pv}.json`) ? JSON.parse(readFileSync(`${dir}fn-${pv}.json`, "utf8")).areas.map((x) => x.n).join(", ") : "");
      if (n.bc !== 1 || n.ab !== 1) note = `BC and Alberta give ${JSON.stringify(n)}, not one reserve and one Metis settlement`;
      else if (names("yt") !== "Test Indian Reserve No. 2") note = `the Yukon file holds "${names("yt")}": settlement land must stay out`;
      else if (names("nt") !== "Test River Reserve No. 1") note = `the Northwest Territories file holds "${names("nt")}": land claim lands must stay out`;
    } catch (e) { note = String(e.message || e).split("\n")[0].slice(0, 200); }
    h.results.push({ sport: S, step: "First Nation land: settlement land and land claim lands stay out of the outline files", ok: !note, note, shot: "" });
  }
}
