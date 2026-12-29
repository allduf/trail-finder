// Hunting bug hunt, pass 4 (alex's Friday burn, 2026-12-25): pins, tools, My hunts and the trip planner.
// Called by scripts/phone-test.mjs with its own helpers: hunt4ToolsCheck({ phone, step, SITE, wait, SPORTS }).
// What this hunt found, each step below failing before its fix:
//  - In native 3D (iPhone and Android) "Tap the map to place it" did nothing: the phone's own map takes the touch, the pin
//    code only listened for a touch on the page, and Hunting opened its spot card instead. Skiing and Fishing pins the same.
//  - "Tap the map to place it: Trail camera" stayed up after switching to MTB, and came back with Hunting.
//  - Measure's bar and the pin banner lay on top of each other when both were on.
//  - "Back to truck" with the sheet up: the guide's banner and line were behind the sheet.
//  - Deleting the pin you are guided to left "You're at Truck" on the map.
//  - The trip planner's "draw a walk" bar sat on the Sport, Layers and 3D buttons.
//  - French: "Harvest: 1", "Pressure", "à camp", the harvest line of the trip log, the truck's name on its native 3D card
//    ("Truck, Dec 25" beside the page's "Camion, 25 déc."), compass distances "1.0 km", "Utiliser my location".
//  - The compass card's Range button used a text symbol in place of the app's line icon, and its Range couldn't be set
//    in native 3D (a drag on the phone's own map never reaches the page): a tap sets it there.
// The phone's map is a stand-in (a short copy of the phone test's "App builds" one): it keeps what the page sends
// (window.__tm.layers) and plays the phone's events (window.__tm.fire).

// In the page before its own scripts: the app's map plugin, as an iPhone build that draws every 3D feature natively.
export function nativeStandIn({ lang, sport }) {
  try {
    localStorage.setItem("tf:sport", JSON.stringify(sport));
    localStorage.setItem("tf:appUpdateSeen", "99999:" + Date.now());
    if (lang) localStorage.setItem("tf:lang", lang);
  } catch {}
  const keys = ["air", "avy", "contours", "fish", "flyover", "ground", "hunt", "moto", "offline", "pins", "radar", "search", "smoke", "tools"];
  const tm = (window.__tm = { opens: [], layers: [], on: {}, screen: false });
  tm.fire = (name, e) => { if (name === "closed") tm.screen = false; (tm.on[name] || []).forEach((fn) => fn(e)); };
  const ok = (v) => Promise.resolve(v);
  const TrailMap = {
    features: () => ok({ keys }),
    open: (o) => { tm.opens.push(o); tm.screen = true; return ok(undefined); },
    update: () => ok(), offline: () => ok({ areas: {} }),
    layer: (o) => { tm.layers.push(o); return ok(); },
    close: () => { if (!tm.screen) return ok(); setTimeout(() => { const c = window.tfLeaflet.getCenter(); tm.fire("closed", { lat: c.lat, lon: c.lng, zoom: 12, bearing: 0, details: false, layers: false, open: -1 }); }, 0); return ok(); },
    addListener: (name, fn) => { (tm.on[name] = tm.on[name] || []).push(fn); return ok({ remove() {} }); },
  };
  const other = () => new Proxy({}, { get: (_, k) => (k === "then" ? undefined : k === "getInfo" ? () => ok({ build: "320", version: "1.0" }) : () => ok(k === "addListener" ? { remove() {} } : {})) });
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "ios", isPluginAvailable: (n) => n === "TrailMap",
    registerPlugin: (n) => (n === "TrailMap" ? TrailMap : other()), Plugins: { TrailMap } };
}

export async function hunt4ToolsCheck(h) {
  const { phone, step, SITE, wait, SPORTS } = h;
  if (!SPORTS.includes("hunt")) return;
  const ready = async (page) => {
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(500);
    await page.keyboard.press("Escape").catch(() => {});
  };
  const pick = (page, sport) => page.evaluate((s) => { const el = document.getElementById("sport"); if (el.value !== s) { el.value = s; el.dispatchEvent(new Event("change")); } }, sport)
    .then(() => page.waitForFunction((s) => document.body.classList.contains("sport-" + s), sport, { timeout: 15_000 }));
  const points = (page) => page.waitForFunction(() => window.tfPoints && window.tfPoints.addKind, null, { timeout: 15_000 });
  const formOpen = (page) => page.waitForFunction(() => !!document.querySelector("dialog.sp-dlg[open]"), null, { timeout: 5000 }).then(() => true, () => false);
  const closeForm = (page) => page.evaluate(() => { const d = document.querySelector("dialog.sp-dlg[open]"); if (d) d.close(); });

  // ---------- the website's page at iPhone size ----------
  {
    const p = await phone(), { page } = p;
    try {
      await ready(page); await pick(page, "hunt"); await points(page);

      // native-map.js hands a tap on the phone's map to the flat map as its "click": while placing, that is the pin's spot.
      await step(p, "hunt4", "Hunting bug hunt 4: a tap the phone's map hands to the flat map places the pin", async () => {
        await page.evaluate(() => { window.tfPoints.addKind("cam"); });
        await page.waitForFunction(() => document.body.classList.contains("sp-picking"), null, { timeout: 5000 });
        await page.evaluate(() => { const m = window.tfLeaflet, ll = m.getCenter(); m.fire("click", { latlng: ll, layerPoint: m.latLngToLayerPoint(ll), containerPoint: m.latLngToContainerPoint(ll) }); });
        const open = await formOpen(page), still = await page.evaluate(() => document.body.classList.contains("sp-picking"));
        await closeForm(page);
        if (!open || still) throw new Error(`after the map's own click the pin form is ${open ? "open" : "not open"} and "Tap the map to place it" is ${still ? "still up" : "gone"}`);
      }, 300);

      await step(p, "hunt4", "Hunting bug hunt 4: placing a pin ends with the sport, and never shares the top of the map with Measure", async () => {
        const bad = [];
        await page.evaluate(() => { window.tfPoints.addKind("cam"); });
        await page.waitForFunction(() => document.body.classList.contains("sp-picking"), null, { timeout: 5000 });
        await pick(page, "mtb"); await wait(400);
        if (await page.evaluate(() => document.body.classList.contains("sp-picking") || !!document.querySelector(".sp-banner:not(.sp-guide):not(.hn-meas)"))) bad.push('"Tap the map to place it" stays up in MTB');
        await pick(page, "hunt"); await wait(400);
        if (await page.evaluate(() => document.body.classList.contains("sp-picking"))) bad.push("it comes back with Hunting");
        // Measure first, then a pin: the measure ends. A pin first, then Measure: the placing ends.
        const both = () => page.evaluate(() => document.body.classList.contains("sp-picking") && document.body.classList.contains("hn-measuring"));
        await page.evaluate(() => { window.tfPoints.addKind("cam"); document.getElementById("hnMeasure").click(); }); await wait(400);
        if (await both()) bad.push("Measure started while placing a pin: both bars are up");
        await page.evaluate(() => { if (!document.body.classList.contains("hn-measuring")) document.getElementById("hnMeasure").click(); }); await wait(200);
        await page.evaluate(() => { window.tfPoints.addKind("cam"); }); await wait(400);
        if (await both()) bad.push("a pin started while measuring: both bars are up");
        await page.evaluate(() => { if (document.body.classList.contains("hn-measuring")) document.getElementById("hnMeasure").click(); const x = document.querySelector('.sp-banner [data-a="x"]'); if (x) x.click(); });
        if (bad.length) throw new Error(bad.join("; "));
      }, 300);

      await step(p, "hunt4", "Hunting bug hunt 4: Back to truck shows its guide over the map, and it goes with the truck", async () => {
        const bad = [];
        await page.evaluate(() => window.tfPoints.markTruck(null));
        await page.waitForFunction(() => window.tfPoints.hasTruck(), null, { timeout: 10_000 });
        await page.evaluate(() => { if (window.tfSnapTo) window.tfSnapTo("full"); }); await wait(700);
        await page.evaluate(() => window.tfPoints.backToTruck(null));
        await page.waitForSelector(".sp-banner.sp-guide", { timeout: 5000 });
        await wait(900);
        const seen = await page.evaluate(() => { const b = document.querySelector(".sp-banner.sp-guide"), r = b.getBoundingClientRect(), el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { on: !!el && b.contains(el), top: Math.round(r.top) }; });
        if (!seen.on) bad.push(`the guide's banner (top at ${seen.top}) is under the sheet`);
        // The truck deleted from its card: the guide goes too.
        const opened = await page.evaluate(() => {
          const t = window.tfPoints.list("hunt").find((x) => x.kind === "truck"); let hit = false;
          if (t) window.tfLeaflet.eachLayer((l) => { if (!hit && l.getLatLng && l.options && l.options.title === t.name && l.listens && l.listens("click")) { const q = l.getLatLng(); if (Math.abs(q.lat - t.lat) < 1e-6 && Math.abs(q.lng - t.lon) < 1e-6) { hit = true; l.fire("click", { latlng: q }); } } });
          return hit;
        });
        const del = page.locator('dialog[open] [data-a="del"]');
        if (opened && await del.waitFor({ timeout: 5000 }).then(() => true, () => false)) {
          await del.click(); await wait(200); await del.click(); await wait(900);
          if (await page.evaluate(() => !!document.querySelector(".sp-banner.sp-guide"))) bad.push("the guide's banner stays after its pin is deleted");
        } else bad.push("the test couldn't open the truck's card");
        await page.evaluate(() => { const x = document.querySelector('.sp-banner.sp-guide [data-a="x"]'); if (x) x.click(); });
        if (bad.length) throw new Error(bad.join("; "));
      }, 300);

      await step(p, "hunt4", "Hunting bug hunt 4: the trip's draw-a-walk bar sits under the map's buttons", async () => {
        const r = await page.evaluate(() => {
          const bar = document.querySelector(".ht-draw"); if (!bar) return null;
          const was = bar.hidden; bar.hidden = false; if (!bar.textContent.trim()) bar.innerHTML = "<b>Draw the walk</b>";
          const b = bar.getBoundingClientRect(), hit = ["sportMapBtn", "layersBtn", "btn3d"].filter((id) => { const el = document.getElementById(id), q = el && el.getBoundingClientRect(); return q && q.width && b.left < q.right && b.right > q.left && b.top < q.bottom && b.bottom > q.top; });
          bar.hidden = was;
          return { top: Math.round(b.top), hit };
        });
        if (!r) throw new Error("no draw-a-walk bar on the page");
        if (r.hit.length) throw new Error(`the bar (top at ${r.top}) covers ${r.hit.join(", ")}`);
        // And never on the compass card, which sits in the same slot (code review, 2026-12-25): they go one under the other.
        const o = await page.evaluate(async () => {
          const nap = (ms) => new Promise((r) => setTimeout(r, ms));
          if (!window.tfCompass || !window.tfCompass.start) return null;
          window.tfCompass.start(); await nap(400);
          const bar = document.querySelector(".ht-draw"), card = document.querySelector(".cp-card");
          if (!card || !card.getClientRects().length) { window.tfCompass.stop(); return null; }
          const was = bar.hidden; bar.hidden = false; if (!bar.textContent.trim()) bar.innerHTML = "<b>Draw the walk</b>";
          window.dispatchEvent(new Event("tf:bars")); await nap(300);
          const b = bar.getBoundingClientRect(), c = card.getBoundingClientRect();
          const over = b.left < c.right && b.right > c.left && b.top < c.bottom && b.bottom > c.top;
          bar.hidden = was; bar.style.top = ""; window.tfCompass.stop(); window.dispatchEvent(new Event("tf:bars")); await nap(200);
          return { over, bar: Math.round(b.top), card: Math.round(c.top) };
        });
        if (!o) throw new Error("the test couldn't show the compass card");
        if (o.over) throw new Error(`the walk bar (top at ${o.bar}) lies on the compass card (top at ${o.card})`);
      }, 200);

      await step(p, "hunt4", "Hunting bug hunt 4: the compass card's Range button has the app's line icon", async () => {
        const r = await page.evaluate(() => { const b = document.querySelector('.cp-card [data-c="range"]'); return b ? { svg: !!b.querySelector("svg"), text: b.textContent.trim() } : null; });
        if (!r) throw new Error("no compass card on the page");
        if (!r.svg || /◎/.test(r.text)) throw new Error(`the Range button reads "${r.text}"${r.svg ? "" : " with no line icon"}`);
      }, 200);
    } finally { await p.ctx.close().catch(() => {}); }
  }

  // ---------- the iPhone app's page over native 3D ----------
  for (const lang of ["en", "fr"]) {
    const p = await phone(), { page } = p;
    try {
      await p.ctx.addInitScript(nativeStandIn, { lang, sport: "hunt" });
      await ready(page); await points(page);
      const open3d = async () => {
        if (await page.evaluate(() => !!(window.tfNative && window.tfNative.isOpen && window.tfNative.isOpen()))) return;
        await page.locator("#btn3d").click({ timeout: 5000 }).catch(() => {});
        await page.waitForFunction(() => !!(window.tfNative && window.tfNative.isOpen && window.tfNative.isOpen()), null, { timeout: 15_000 });
      };
      const toolState = () => page.evaluate(() => { const l = (window.__tm.layers || []).filter((x) => x.key === "tools").pop(); try { return l ? JSON.parse(String(l.data).split("\u0001")[0]) : null; } catch { return null; } });

      if (lang === "en") for (const sport of ["hunt", "fish", "ski"].filter((s) => SPORTS.includes(s))) {
        await step(p, "hunt4", `Hunting bug hunt 4: iPhone and Android native 3D, a tap on the map places the pin (${{ hunt: "Hunting", fish: "Fishing", ski: "Skiing" }[sport]})`, async () => {
          await pick(page, sport); await wait(800); await open3d();
          await page.evaluate((s) => { s === "hunt" ? window.tfPoints.addKind("cam") : window.tfPoints.add(); }, sport);
          await page.waitForFunction(() => document.body.classList.contains("sp-picking"), null, { timeout: 5000 });
          // The page tells the phone's map a tool that takes taps is on (native-tools.js, a look every 0.3 s).
          let st = null;
          for (let i = 0; i < 12 && !(st && st.taps); i++) { await wait(250); st = await toolState(); }
          if (!st || !st.taps || !st.tool) throw new Error(`the phone's map is not told that the next tap places a pin (tool "${st ? st.tool : ""}", taps ${st ? st.taps : "none"})`);
          await page.evaluate(() => { const c = window.tfLeaflet.getCenter(); window.__tm.fire("toolTap", { lat: c.lat + 0.002, lon: c.lng + 0.002, i: -1 }); });
          const open = await formOpen(page);
          const r = await page.evaluate(() => { const sp = document.getElementById("hnSpot"); return { picking: document.body.classList.contains("sp-picking"), spot: !!sp && !sp.hidden && document.body.classList.contains("sport-hunt") && !!sp.textContent.trim() }; });
          await closeForm(page);
          if (!open || r.picking) throw new Error(`after the tap the pin form is ${open ? "open" : "not open"}${r.picking ? ' and "Tap the map to place it" is still up' : ""}`);
        }, 400);
      }

      if (lang === "fr") {
        await step(p, "hunt4", "Hunting bug hunt 4: French, the truck's name on its native 3D card and the compass distances", async () => {
          const bad = [];
          await open3d();
          await page.evaluate(() => window.tfPoints.markTruck(null));
          let names = [];
          for (let i = 0; i < 16; i++) {
            await wait(400);
            names = await page.evaluate(() => { const l = (window.__tm.layers || []).filter((x) => x.key === "pins").pop(), o = [...(window.__tm.opens || [])].pop(), all = [l && l.data, o && o.pins, o && o.dots, o && o.features && o.features.pins].filter(Boolean).join(" ");
              return [...all.matchAll(/"n":"((?:Truck|Camion)[^"]*)"/g)].map((m) => m[1]); });
            if (names.length) break;
          }
          if (!names.length) bad.push("the truck pin never reached the phone's map");
          else if (names.some((n) => /^Truck/.test(n))) bad.push(`the truck's native card is named "${names.find((n) => /^Truck/.test(n))}"`);
          // The compass: its distance marks along the sight line go to the phone's map as words.
          await page.evaluate(() => { window.tfLeaflet.setZoom(11, { animate: false }); if (window.tfCompass) window.tfCompass.start(); });
          let marks = [];
          for (let i = 0; i < 16; i++) {
            await wait(400);
            marks = await page.evaluate(() => { const l = (window.__tm.layers || []).filter((x) => x.key === "tools").pop(); const g = l ? String(l.data).split("\u0001")[2] || "" : ""; return [...g.matchAll(/"t":"([^"]*km)"/g)].map((m) => m[1]); });
            if (marks.length) break;
          }
          if (marks.some((m) => /\d\.\d/.test(m))) bad.push(`a compass distance reads "${marks.find((m) => /\d\.\d/.test(m))}"`);
          // Range in native 3D: a tap sets how far (a drag never reaches the page there).
          await page.evaluate(() => { const b = document.querySelector('.cp-card [data-c="range"]'); if (b && b.getAttribute("aria-pressed") !== "true") b.click(); });
          await wait(500);
          const before = await page.evaluate(() => window.tfCompass.state().range);
          await page.evaluate(() => { const s = window.tfCompass.state(), c = s.you || { lat: window.tfLeaflet.getCenter().lat, lon: window.tfLeaflet.getCenter().lng }; window.__tm.fire("toolTap", { lat: c.lat + 0.009, lon: c.lon, i: -1 }); });
          await wait(500);
          const after = await page.evaluate(() => window.tfCompass.state().range);
          if (!(Math.abs(after - 1000) < 60)) bad.push(`a tap 1 km away in native 3D left the range at ${Math.round(after)} m (was ${Math.round(before)} m)`);
          await page.evaluate(() => { if (window.tfCompass) window.tfCompass.stop(); });
          if (bad.length) throw new Error(bad.join("; "));
        }, 400);

        await step(p, "hunt4", "Hunting bug hunt 4: French, the trip log and My hunts lines", async () => {
          const got = await page.evaluate(() => { const t = window.tfLang.t; return ["Harvest: 1", "Harvest: Moose", "6:10 a.m. · at camp", "Pressure", "1 harvest in the log. Reporting, tagging and inspection rules are in the regulations.", "Use my location"].map((s) => t(s)); });
          const en = got.filter((s) => /Harvest|Pressure|à camp|harvest in the log|my location/.test(s));
          if (en.length) throw new Error("not in French: " + en.map((s) => `"${s.slice(0, 40)}"`).join(", "));
        }, 200);
      }
    } finally { await p.ctx.close().catch(() => {}); }
  }
}
