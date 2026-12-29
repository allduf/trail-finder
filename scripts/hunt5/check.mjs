// Hunting report picked back up (2026-12-28, the open findings of the Fable Hunting bug hunt pass 4 of 2026-12-25).
// Called by scripts/phone-test.mjs with its own helpers: hunt5Check({ phone, step, SITE, wait, SPORTS }).
// What was still open, each step below failing before its fix:
//  - F7: a spot on Yukon settlement land or the Northwest Territories' land claim lands led its card with "First Nation
//    reserve", a land trust's nature preserve in New Brunswick with "No hunting here, Ecological reserve", a territorial
//    park and a Quebec regional park with "Provincial park", a Nova Scotia nature reserve with "Ecological reserve", and
//    the Moose River bird sanctuary (Ontario) with "National wildlife area".
//  - F14: a season list with one row a year old and one not yet read "No general season today" from last year's dates.
//  - F16: in native 3D (iPhone and Android) the offline "Draw a square" did nothing: the phone's own map takes the drag.
// The places are made up: squares in the areas files' own packing (the first corner times 10,000, then steps).
import { nativeStandIn } from "../hunt4/check-tools.mjs";

const sq = (lat, lon) => ({ b: [lat - 0.05, lon - 0.05, lat + 0.05, lon + 0.05], g: [[Math.round((lat - 0.05) * 1e4), Math.round((lon - 0.05) * 1e4), 1000, 0, 0, 1000, -1000, 0]] });
const UPD = "2026-12-15T00:00:00.000Z";
// [file, place, what the card must say, what it must not say]
const PLACES = [
  ["yt", { k: "reserve", n: "Test First Nation", p: "yt", ...sq(60.9, -135.4) }, [/Ask first/, /Settlement land/, /written permission/, /Canada Lands Survey/], [/First Nation reserve/, /Reserve land/]],
  ["yt", { k: "park", n: "Test Valley", t: "Territorial Park", p: "yt", ...sq(61.6, -135.4) }, [/Territorial park/], [/Provincial park/]],
  ["nt", { k: "reserve", n: "Test Lands", p: "nt", ...sq(65.3, -126.8) }, [/Ask first/, /Settlement land/, /beneficiaries/], [/First Nation reserve/, /Reserve land/]],
  ["nt", { k: "reserve", n: "Test River Reserve No. 1", p: "nt", ...sq(60.8, -115.8) }, [/Ask first/, /First Nation reserve/], [/Settlement land/]],
  ["nb", { k: "eco", n: "Test Nature Preserve", t: "Nature Preserve", p: "nb", ...sq(46.2, -66.4) }, [/Ask first/, /Nature preserve \(conservation group\)/, /the group decides/], [/No hunting here/, /Ecological reserve/, /ecological reserves/]],
  ["ns", { k: "eco", n: "Test Bog", t: "Nature Reserve", p: "ns", ...sq(45.1, -63.1) }, [/No hunting here/, /Nature reserve/, /Nova Scotia's nature reserves/], [/Ecological reserve/, /ecological reserves/]],
  ["qc", { k: "park", n: "Parc régional d'essai", t: "Entente", p: "qc", ...sq(46.4, -73.9) }, [/Regional park \(Quebec\)/], [/Provincial park/]],
  ["on", { k: "nwa", n: "Test River Migratory Bird Sanctuary", p: "on", ...sq(51.3785, -93.2794) }, [/Migratory bird sanctuary/, /migratory birds/], [/National wildlife area/, /Canadian Wildlife Service/]],
];
const mid = (a) => [(a.b[0] + a.b[2]) / 2, (a.b[1] + a.b[3]) / 2];
// Ontario WMU 20, nothing in season today: one row opened over a year ago (last year's list), one four months ago.
const d = (days) => { const t = new Date(Date.now() + days * 864e5); return `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][t.getMonth()]} ${t.getDate()}, ${t.getFullYear()}`; };
const ON_SEASONS = { updated: UPD, src: "Ontario Hunting Regulations Summary (resident seasons)", url: "https://www.ontario.ca/document/ontario-hunting-regulations-summary/", wmu: {
  20: [["Moose", "Bows only", "", `${d(-400)} - ${d(-393)}`, 0], ["Ruffed grouse", "", "", `${d(-120)} - ${d(-60)}`, 0]],
} };

export async function hunt5Check(h) {
  const { phone, step, SITE, wait, SPORTS } = h;
  if (!SPORTS.includes("hunt")) return;
  const json = (r, body) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
  const S = "hunt5";
  const stubs = async (page) => {
    for (const pv of [...new Set(PLACES.map((x) => x[0]))]) await page.route(`**/data/hunting/areas-${pv}.json*`, (r) => json(r, { updated: UPD, areas: PLACES.filter((x) => x[0] === pv).map((x) => x[1]) }));
    await page.route("**/data/hunting/seasons-on.json*", (r) => json(r, ON_SEASONS));
    await page.route(/open-meteo\.com/, (r) => r.abort());
  };
  const ready = async (page) => {
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(500);
    await page.keyboard.press("Escape").catch(() => {});
    await page.evaluate(() => { const el = document.getElementById("sport"); if (el.value !== "hunt") { el.value = "hunt"; el.dispatchEvent(new Event("change")); } });
    await page.waitForFunction(() => document.body.classList.contains("sport-hunt") && window.tfHunt && window.tfHunt.trip && window.tfLeaflet, null, { timeout: 20_000 });
  };
  const spotAt = async (page, lat, lon, zoom = 10) => {
    await page.evaluate(([a, b, z]) => { const dl = document.querySelector("dialog[open]"); if (dl) dl.close(); const sp = document.getElementById("hnSpot"); if (sp) sp.innerHTML = ""; window.tfLeaflet.setView([a, b], z, { animate: false }); window.tfHunt.trip.openAt(a, b); }, [lat, lon, zoom]);
    await page.waitForFunction(() => !!document.querySelector("#hnSpot .hn-zone"), null, { timeout: 25_000 });
    await wait(400);
    return page.evaluate(() => { document.querySelectorAll("#hnSpot details").forEach((x) => { x.open = true; }); return document.getElementById("hnSpot").innerText.replace(/\s+/g, " "); });
  };

  // ---------- the website's page at iPhone size ----------
  for (const lang of ["", "fr"]) {
    const p = await phone(), { page } = p;
    try {
      await stubs(page);
      await page.addInitScript((l) => { try { localStorage.setItem("tf:sport", JSON.stringify("hunt")); if (l) localStorage.setItem("tf:lang", l); localStorage.removeItem("tf:huntAlarms"); } catch {} }, lang);
      await ready(page);
      await page.evaluate(() => { const t = document.querySelector("#tabbar [data-nav=hunt]"); if (t) t.click(); });
      await wait(600);
      if (!lang) {
        await step(p, S, "Hunting report: each kind of land leads the card with its own name and rule (settlement land, land trust preserve, territorial and regional parks, bird sanctuary)", async () => {
          const bad = [];
          for (const [, a, must, never] of PLACES) {
            const t = await spotAt(page, ...mid(a));
            const miss = must.filter((re) => !re.test(t)), wrong = never.filter((re) => re.test(t));
            if (miss.length || wrong.length) bad.push(`${a.n}: ${miss.length ? `no ${miss.map(String).join(", ")}` : ""}${wrong.length ? ` still ${wrong.map(String).join(", ")}` : ""}`);
          }
          if (bad.length) throw new Error(bad.join(" · ").slice(0, 400));
        }, 300);
        await step(p, S, "Hunting report: a season list with a row a year old says next season's dates aren't out yet", async () => {
          const t = await spotAt(page, 49.8632, -88.5174, 9);   // Ontario WMU 20 (the stubbed list)
          if (!/WMU 20\b/.test(t)) throw new Error(`the spot isn't in Ontario's WMU 20 ("${t.slice(0, 80)}")`);
          const now = await page.evaluate(() => (document.getElementById("hnNow") || {}).innerText || "");
          if (/No general season today/.test(t + now) || !/Next season's dates aren't out yet/.test(t)) throw new Error(`with last year's moose week in the list the card says "${(/No general season today|In season today[^.]*/.exec(t + now) || ["nothing about the dates' age"])[0]}"`);
        }, 300);
        await step(p, S, "Hunting report: the offline square is still drawn with a drag on the flat map", async () => {
          await page.evaluate(() => { window.tfLeaflet.setView([50.32, -122.8], 11, { animate: false }); });
          await wait(500);
          await page.evaluate(() => { const b = document.getElementById("hnOffDraw"); if (b) b.click(); });
          await page.waitForFunction(() => document.body.classList.contains("hn-squaring"), null, { timeout: 5000 });
          const box = await page.evaluate(() => { const r = window.tfLeaflet.getContainer().getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + Math.min(r.height, innerHeight) / 2 }; });
          await page.mouse.move(box.x - 70, box.y - 60); await page.mouse.down(); await page.mouse.move(box.x, box.y, { steps: 4 }); await page.mouse.move(box.x + 70, box.y + 60, { steps: 4 }); await page.mouse.up();
          await wait(500);
          const r = await page.evaluate(() => { const bar = document.querySelector(".sp-banner [data-sq=save]"); const out = { save: !!bar && !!bar.getClientRects().length }; const c = document.querySelector(".sp-banner [data-sq=cancel]"); if (c) c.click(); out.left = document.body.classList.contains("hn-squaring"); return out; });
          if (!r.save) throw new Error("after a drag over the map the bar has no Save for the square");
          if (r.left) throw new Error("Cancel left the square tool on");
        }, 300);
      } else {
        await step(p, S, "Hunting report: French, the new land names and rules", async () => {
          const bad = [];
          for (const [, a] of PLACES.filter((x) => /Test First Nation|Test Nature Preserve|Test Valley|Test Bog/.test(x[1].n))) {
            const t = await spotAt(page, ...mid(a));
            const en = /Settlement land|Nature preserve|Territorial park|Nature reserve|written permission|the group decides|isn't permitted|Ask first/.exec(t);
            if (en) bad.push(`${a.n}: "${en[0]}" in English`);
            if (a.n === "Test First Nation" && !/Terre visée par un règlement/.test(t)) bad.push(`${a.n}: the card doesn't say "Terre visée par un règlement"`);
          }
          if (bad.length) throw new Error(bad.join(" · "));
        }, 300);
      }
    } finally { await p.ctx.close().catch(() => {}); }
  }

  // ---------- the app's page over native 3D (iPhone and Android) ----------
  {
    const p = await phone(), { page } = p;
    try {
      await stubs(page);
      await p.ctx.addInitScript(nativeStandIn, { lang: "", sport: "hunt" });
      await ready(page);
      await step(p, S, "Hunting report: iPhone and Android native 3D, the offline square is two taps on the map", async () => {
        await page.evaluate(() => { window.tfLeaflet.setView([50.32, -122.8], 11, { animate: false }); });
        if (!(await page.evaluate(() => !!(window.tfNative && window.tfNative.isOpen && window.tfNative.isOpen())))) {
          await page.locator("#btn3d").click({ timeout: 5000 }).catch(() => {});
          await page.waitForFunction(() => !!(window.tfNative && window.tfNative.isOpen && window.tfNative.isOpen()), null, { timeout: 15_000 });
        }
        await page.evaluate(() => { const sp = document.getElementById("hnSpot"); if (sp) sp.innerHTML = ""; });
        await page.waitForFunction(() => !!document.getElementById("hnOffDraw"), null, { timeout: 10_000 });
        await page.evaluate(() => document.getElementById("hnOffDraw").click());
        const toolState = () => page.evaluate(() => { const l = (window.__tm.layers || []).filter((x) => x.key === "tools").pop(); try { return l ? JSON.parse(String(l.data).split("\u0001")[0]) : null; } catch { return null; } });
        let st = null;
        for (let i = 0; i < 12 && !(st && st.taps); i++) { await wait(250); st = await toolState(); }
        if (!(await page.evaluate(() => !!(window.tfNative && window.tfNative.isOpen())))) throw new Error("starting the square closed the phone's 3D map");
        if (!st || !st.taps || !st.tool) throw new Error(`the phone's map is not told that its taps draw the square (tool "${st ? st.tool : ""}", taps ${st ? st.taps : "none"})`);
        const says = () => page.evaluate(() => ((document.querySelector(".sp-banner [data-sq]") || { closest() {} }).closest(".sp-banner") || {}).innerText || "");
        const first = await says();
        if (/Drag/.test(first) || !/Tap two opposite corners/.test(first)) throw new Error(`over the phone's map the bar says "${first.replace(/\s+/g, " ").slice(0, 80)}"`);
        await page.evaluate(() => { const c = window.tfLeaflet.getCenter(); window.__tm.fire("toolTap", { lat: c.lat + 0.03, lon: c.lng - 0.05, i: -1 }); });
        await wait(200);
        const second = await says();
        await page.evaluate(() => { const c = window.tfLeaflet.getCenter(); window.__tm.fire("toolTap", { lat: c.lat - 0.03, lon: c.lng + 0.05, i: -1 }); });
        await wait(400);
        const r = await page.evaluate(() => { const b = document.querySelector(".sp-banner [data-sq=save]"), sp = document.getElementById("hnSpot"); return { save: !!b, text: ((document.querySelector(".sp-banner [data-sq]") || { closest() {} }).closest(".sp-banner") || {}).innerText || "", spot: !!sp && !!sp.textContent.trim() }; });
        if (!/opposite corner/.test(second)) throw new Error(`after the first corner the bar says "${second.replace(/\s+/g, " ").slice(0, 80)}"`);
        if (!r.save) throw new Error(`after two taps there is no square to save (the bar says "${r.text.replace(/\s+/g, " ").slice(0, 80)}")`);
        if (r.spot) throw new Error("the corner taps opened the spot card");
        // The square goes to the phone's map with the tool's own shapes, and the bar stays in view until it's closed.
        let geo = "";
        for (let i = 0; i < 10 && !/MultiLineString/.test(geo); i++) { await wait(300); geo = await page.evaluate(() => { const l = (window.__tm.layers || []).filter((x) => x.key === "tools").pop(); return l ? String(l.data).split("\u0001")[2] || "" : ""; }); }
        st = await toolState();
        if (!/MultiLineString/.test(geo)) throw new Error("the square is not sent to the phone's map");
        if (!st || st.tool !== "square") throw new Error("with the square drawn the phone's map no longer makes room for its bar");
        await page.evaluate(() => { const c = document.querySelector(".sp-banner [data-sq=cancel]"); if (c) c.click(); });
        if (await page.evaluate(() => document.body.classList.contains("hn-squaring"))) throw new Error("Cancel left the square tool on");
      }, 400);
    } finally { await p.ctx.close().catch(() => {}); }
  }
}
