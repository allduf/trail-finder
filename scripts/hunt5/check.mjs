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

// alex's iPhone test of 2026-12-30 (three recordings, build 498, Hunting in native 3D):
//  - Limited entry hunts in MU 2-11: the first row read "7002 Deer, Antlerless 17.4:1 7058 Francois Lake 6-04 A* Feb 1-
//    Feb 15 Antlerless, 3 tags, 14.3:1": two hunts of the synopsis in one (LEH_LINES are its own lines, as pdftotext gives them).
//  - The 50 m ring label sat under the spot's pin.
//  - "Hunting today" said wind from NW, scent drifts SE, right above Conditions' from SW, scent drifts NE.
const LEH_LINES = [
  "  7002     Pemberton         2-11               Oct 1-Oct 31      Antlerless                               17.4:1            7058     Francois Lake        6-04        A*      Feb 1-Feb 15        Antlerless          3             14.3:1",
  " 4154     Cariboo            5-02         D     Oct 1-Oct 14       Bull          28          19.3:1           4222      Smithers              6-04***               Sept 1-Sept 9 &      Bull                5           2.4:1",
  " 4155     Cariboo            5-02         D     Oct 15-Oct 31      Bull          10          19.7:1                                                                 Nov 16-Nov 20",
  " 4160     Cariboo            5-04 \uF0EA       A     Oct 1-Oct 14       Bull          1           12.0:1           4227      Smithers              6-08**                Sept 1-Sept 9 &      Bull               7            2.0:1",
  // Rows that wrap: 4234's odds sit alone on the next line and its second dates on the one after; 2150 has no odds
  // printed and 2149 has "N/A" (code review of this fix, 2026-12-30).
  "                                                                                                              4234      Smithers              6-01                  Sept 10-Oct 19 &     Bull               88",
  " 4174     Cariboo            5-10               Oct 1-Oct 14       Bull          8            7.8:1                                                                                                                      8.3:1",
  "                                                                                                                                                                    Oct 23-Nov 15",
  " 4175     Cariboo            5-10               Oct 15-Oct 31      Bull          4            0.0:1",
  "                                                                                                              4235      Smithers              6-02        A         Sept 10-Oct 19 &     Bull               50",
  " 4176     Cariboo            5-10               Nov 1-Nov 15       Bull          4            0.0:1                                                                 Oct 23-Nov 15                                        3.3:1",
  "    2149    Creston               4-06**         B     Sept 10-Sept 30    Antlerless      19           N/A",
  "    2150    Fort Steele           4-22***        E     Sept 10-Sept 30    Antlerless      18",
].join("\n");
const DRAWS = { updated: UPD, bcSrc: "BC Limited Entry Hunting Regulations Synopsis (last year's first-choice odds)", ab: {}, abSrc: "", bc: {
  "2-11": [{ c: "7002", s: "Deer", a: "Pemberton", z: "", d: "Oct 1 - Oct 31", k: "Antlerless", n: null, o: "17.4:1" }, { c: "5001", s: "Mountain goat", a: "Mt. Meager", z: "A", d: "Sept 1 - Oct 31", k: "Adult", n: 10, o: "14.6:1" },
    { c: "7998", s: "Deer", a: "Test Creek", z: "", d: "Nov 1 - Nov 15", k: "Antlerless", n: 18, o: "" }, { c: "7999", s: "Deer", a: "Test Lake", z: "", d: "Nov 1 - Nov 15", k: "Antlerless", n: 19, o: "", q: "na" }],
} };

export async function hunt5Check(h) {
  const { phone, step, SITE, wait, SPORTS, wxThreeModels } = h;
  if (!SPORTS.includes("hunt")) return;
  const json = (r, body) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
  const S = "hunt5";
  const stubs = async (page) => {
    for (const pv of [...new Set(PLACES.map((x) => x[0]))]) await page.route(`**/data/hunting/areas-${pv}.json*`, (r) => json(r, { updated: UPD, areas: PLACES.filter((x) => x[0] === pv).map((x) => x[1]) }));
    await page.route("**/data/hunting/seasons-on.json*", (r) => json(r, ON_SEASONS));
    await page.route("**/data/hunting/draws.json*", (r) => json(r, DRAWS));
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
        await step(p, S, "Hunting report: BC limited entry hunts are read one by one from the synopsis (no tag count, two-part seasons, footnote marks)", async () => {
          const { bcLeh } = await import("../hunting-parse.mjs");
          const o = bcLeh(LEH_LINES), row = (mu, c) => (o[mu] || []).find((r) => r.c === c), bad = [];
          const a = row("2-11", "7002"), b = row("6-4", "7058"), c = row("6-4", "4222"), d = row("5-4", "4160"), e = row("5-2", "4155");
          if (!a || a.k !== "Antlerless" || a.n != null || a.o !== "17.4:1") bad.push(`7002 reads ${JSON.stringify(a)}`);
          if (!b || b.k !== "Antlerless" || b.n !== 3 || b.o !== "14.3:1" || b.d !== "Feb 1 - Feb 15" || b.z !== "A") bad.push(`7058 reads ${JSON.stringify(b)}`);
          if (!c || c.k !== "Bull" || c.d !== "Sept 1 - Sept 9 & Nov 16 - Nov 20" || c.n !== 5) bad.push(`4222 reads ${JSON.stringify(c)}`);
          if (!d || d.z !== "A" || d.d !== "Oct 1 - Oct 14" || d.k !== "Bull") bad.push(`4160 reads ${JSON.stringify(d)}`);
          if (!e || e.d !== "Oct 15 - Oct 31" || e.n !== 10) bad.push(`4155 reads ${JSON.stringify(e)}`);
          const f = row("6-1", "4234"), g = row("6-2", "4235"), h = row("4-22", "2150"), k = row("4-6", "2149");
          if (!f || f.o !== "8.3:1" || f.d !== "Sept 10 - Oct 19 & Oct 23 - Nov 15" || f.n !== 88) bad.push(`4234 (odds and second dates on the lines below) reads ${JSON.stringify(f)}`);
          if (!g || g.o !== "3.3:1" || g.d !== "Sept 10 - Oct 19 & Oct 23 - Nov 15") bad.push(`4235 reads ${JSON.stringify(g)}`);
          if (!h || h.o || h.q || h.n !== 18) bad.push(`2150 (no odds printed) reads ${JSON.stringify(h)}`);
          if (!k || k.o || k.q !== "na") bad.push(`2149 (odds "N/A") reads ${JSON.stringify(k)}`);
          if (bad.length) throw new Error(bad.join(" · ").slice(0, 400));
          // On the card: a hunt the synopsis gives no tag count for shows its odds and no made-up count.
          await spotAt(page, 50.20097, -122.94133, 11);   // MU 2-11, where alex tapped
          const t = await page.evaluate(() => [...document.querySelectorAll("#hnSpot details")].map((x) => x.innerText).find((x) => /Limited entry hunts/.test(x)) || "");
          if (!/7002/.test(t) || !/17\.4/.test(t)) throw new Error(`the card's Limited entry list doesn't show hunt 7002 with its odds ("${t.replace(/\s+/g, " ").slice(0, 120)}")`);
          // No odds in the synopsis: the card said "new" for every such hunt, which the synopsis doesn't say.
          if (/\bnew\b/.test(t)) throw new Error("the Limited entry list calls a hunt \"new\" where the synopsis prints no odds or N/A");
          if (!/19 tags\s*no odds listed/.test(t)) throw new Error("a hunt whose odds the synopsis gives as N/A doesn't say \"no odds listed\"");
          if (/null|undefined|NaN/.test(t)) throw new Error(`the Limited entry list shows "${(/\S*(?:null|undefined|NaN)\S*( \S+)?/.exec(t) || [""])[0]}"`);
        }, 300);
        // alex's iPhone, 2026-12-30: "Can we show the First Nation land too. I'm pretty sure not everyone can hunt there?" It
        // was on the map in violet all along, under "Parks, towns and closures", and nothing in Layers named it.
        await step(p, S, "Hunting report: First Nation land has its own switch in Layers, on from the start, and its own line in the Key", async () => {
          const violet = () => page.evaluate(() => { let n = 0; window.tfLeaflet.eachLayer((l) => { if (l.options && l.options.color === "#7048e8" && l.getLatLngs) n++; }); return n; });
          const sw = (k) => page.evaluate((key) => { const i = document.querySelector(`#hnLayerList input[data-k="${key}"]`); return i ? { on: i.checked, label: i.closest("label").innerText.replace(/\s+/g, " ").trim() } : null; }, k);
          const flip = async (k) => { await page.evaluate((key) => document.querySelector(`#hnLayerList input[data-k="${key}"]`).click(), k); await wait(500); };
          await page.evaluate(() => { const sp = document.getElementById("hnSpot"); if (sp) sp.innerHTML = ""; window.tfLeaflet.setView([60.9, -135.4], 11, { animate: false }); });
          await page.waitForFunction(() => { let n = 0; window.tfLeaflet.eachLayer((l) => { if (l.options && l.options.color === "#7048e8" && l.getLatLngs) n++; }); return n > 0; }, null, { timeout: 20_000 })
            .catch(() => { throw new Error("First Nation land isn't drawn on the map from the start"); });
          const row = await sw("fn");
          if (!row) throw new Error("Layers has no First Nation land switch");
          if (!row.on || !/^First Nation land/.test(row.label)) throw new Error(`the First Nation land switch reads "${row.label}", ${row.on ? "on" : "off"} from the start`);
          const key = await page.evaluate(() => { const b = document.querySelector(".hn-mapkey .hn-keybtn"), box = document.querySelector(".hn-mapkey .hn-keybox"); if (b && box && box.hidden) b.click(); const t = box ? box.innerText.replace(/\s+/g, " ") : ""; if (b && box && !box.hidden) b.click(); return t; });
          if (!/First Nation land Reserve, Metis settlement or settlement land: ask first/.test(key)) throw new Error(`the Key has no line for First Nation land ("${key.slice(0, 120)}")`);
          if (!/Conservation group's preserve: ask first/.test(key)) throw new Error("the Key has no line for the violet preserves of conservation groups, which stay with Parks, towns and closures");
          if (/Reserve: ask first/.test(key)) throw new Error("the Key still lists reserves under Parks, towns and closures too");
          await flip("rules");
          if (!(await violet())) throw new Error("with Parks, towns and closures off, First Nation land left the map too");
          await flip("rules"); await flip("fn");
          const left = await violet();
          await flip("fn");
          if (left) throw new Error("with First Nation land off, it is still drawn");
          if (!(await violet())) throw new Error("First Nation land didn't come back when switched on again");
          // A phone that picked its layers before the switch existed keeps seeing the land.
          await page.evaluate(() => { localStorage.setItem("tf:huntLayers2", JSON.stringify(["zones", "rules"])); localStorage.removeItem("tf:huntFnRow"); });
          await ready(page);
          const kept = await sw("fn");
          if (!kept || !kept.on) throw new Error("a phone with its layers picked before this switch existed lost First Nation land from the map");
          await page.evaluate(() => { localStorage.removeItem("tf:huntLayers2"); });
        }, 300);
        await step(p, S, "Hunting report: a range ring's distance never sits on the spot's pin", async () => {
          const bad = [];
          for (const z of [15, 16, 17]) {
            const r = await page.evaluate(async (zoom) => {
              const map = window.tfLeaflet; map.setView([50.20097, -122.94133], zoom, { animate: false });
              window.tfHunt.trip.openAt(50.20097, -122.94133);
              const sw = [...document.querySelectorAll("#layersMenu input, .hn-layer input")].find((i) => /Range rings/.test((i.closest("label") || {}).textContent || ""));
              if (sw && !sw.checked) sw.click();
              await new Promise((ok) => setTimeout(ok, 700));
              const c = map.latLngToContainerPoint([50.20097, -122.94133]), box = map.getContainer().getBoundingClientRect();
              return [...document.querySelectorAll(".hn-label")].filter((l) => /^\d+ m$/.test(l.textContent.trim())).map((l) => { const q = l.getBoundingClientRect(); const px = box.left + c.x, py = box.top + c.y;
                return { t: l.textContent.trim(), d: Math.round(Math.hypot(q.left + q.width / 2 - px, q.top + q.height / 2 - py)), hit: q.left < px + 16 && q.right > px - 16 && q.top < py + 16 && q.bottom > py - 16 }; });
            }, z);
            if (z === 17 && !r.length) bad.push("no ring has its distance at zoom 17 (is Range rings on?)");
            // 44 px, centre to centre: the label's own half width and the pin's are both inside it, with room for a tilted 3D map.
            for (const l of r) if (l.d < 44 || l.hit) bad.push(`zoom ${z}: "${l.t}" is ${l.d} px from the spot's pin${l.hit ? " and touches it" : ""}`);
          }
          if (bad.length) throw new Error(bad.join(" · ").slice(0, 300));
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

  // ---------- Hunting today, with weather (a stand-in that answers like Open-Meteo for three models) ----------
  if (wxThreeModels) {
    const p = await phone(), { page } = p;
    try {
      await stubs(page);
      await page.route(/open-meteo\.com/, (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: wxThreeModels(r.request().url()) }));
      await page.addInitScript(() => { try { localStorage.setItem("tf:sport", JSON.stringify("hunt")); localStorage.removeItem("tf:huntAlarms"); localStorage.setItem("tf:todayAuto", "true"); } catch {} });   // the Today line reads the weather by itself, as on alex's phone
      await ready(page);
      await page.evaluate(() => { const t = document.querySelector("#tabbar [data-nav=hunt]"); if (t) t.click(); });
      await step(p, S, "Hunting report: Hunting today gives the day's wind, and only Conditions says where your scent drifts now", async () => {
        await spotAt(page, 50.20097, -122.94133, 11);
        await page.waitForFunction(() => { const t = (document.querySelector(".tdy-sum") || {}).textContent || ""; return /\S/.test(t) && !/Checking today|Tap for today/.test(t); }, null, { timeout: 25_000 })   // (on a slower machine the line still read "Checking today's weather…")
          .catch(() => { throw new Error("Hunting today never showed the stand-in weather"); });
        const t = await page.evaluate(() => [...document.querySelectorAll(".tdy-sum")].filter((x) => x.getClientRects().length).map((x) => x.innerText.replace(/\s+/g, " ")).join(" | "));
        if (/scent drifts/.test(t)) throw new Error(`Hunting today's line says where the scent drifts ("${t.slice(0, 120)}"), as Conditions does just below for the spot`);
        if (/\bWind:/.test(t) || (t && !/Wind today/.test(t))) throw new Error(`Hunting today's wind isn't named as the day's ("${t.slice(0, 120)}")`);
      }, 300);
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
