// Skiing's opening while the phone's own map is slow to come (alex's iPhone in Low Power Mode, 2027-01-01, evening: 8 to
// 10 s to a full map, the page standing still 2.7 to 3.5 s of it). Called by scripts/phone-test.mjs:
// openLightCheck({ phone, step, SITE, wait, app }); app(ctx) plays alex's iPhone app. About 25 s.
//  - 1.7 MB of trail text went to the phone's map before it showed: now only what is on the screen, the rest after.
//  - The page's eight line canvases (16 MB each) were painted about 20 times for a picture nobody kept.
//  - The phone's map was asked for only once the app had answered what it can draw, though it says the same each time.
//  - The map was drawn for the whole region, then again at the rider.
// Counted by the test (the app's answers come when it says), so a busy machine can't fail it.
const AT = [50.1163, -122.9574];   // phone-test.mjs: where the phone is

export async function openLightCheck({ phone, step, SITE, wait, app }) {
  const p = await phone(), { page, ctx } = p;
  await app(ctx);
  await ctx.addInitScript(() => {
    for (const [k, v] of [["tf:map3dBy", '{"ski":false}'], ["tf:basemapSki", '"winter"'], ["tf:todayAuto", "false"], ["tf:welcomed", "true"], ["tf:termsOk", JSON.stringify({ v: 99, at: Date.now() })]]) try { localStorage.setItem(k, v); } catch {}
    const TM = window.Capacitor.Plugins.TrailMap, T = window.__ol = { asked: 0, before: 0, after: 0, paints: {}, views: [] };
    const size = (o) => JSON.stringify(o).length, open = TM.open, update = TM.update, features = TM.features;
    TM.open = (o) => { const r = open(o); if (!T.asked) { T.asked = performance.now(); T.at = [o.lat, o.lon, o.zoom]; T.knew = !!T.said; } if (!T.answered) T.before += size(o); return new Promise((ok) => { T.answer = (drawn) => { T.answered = true; r.then((v) => ok(v && v.under ? { under: true, drawn } : v)); }; }); };
    TM.update = (o) => { T[T.answered ? "after" : "before"] += size(o); return update(o); };
    // The app's list of what it draws: on the second visit it comes only when the test lets it.
    TM.features = () => (sessionStorage.getItem("olLate") ? new Promise((ok) => { T.say = () => { T.said = true; features().then(ok); }; }) : (T.said = true, features()));
    let L0; Object.defineProperty(window, "L", { configurable: true, get: () => L0, set: (v) => { L0 = v; } });
    const hook = setInterval(() => {
      const P = window.L && L.Canvas && L.Canvas.prototype;
      if (!P || !P._redraw) return;
      clearInterval(hook);
      const draw = P._redraw;
      P._redraw = function () { if (T.asked && !T.answered && performance.now() - T.asked < 1700) { const k = (this.options && this.options.pane) || "?"; T.paints[k] = (T.paints[k] || 0) + 1; } return draw.apply(this, arguments); };
    }, 5);
  });
  const load = async () => {
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForFunction(() => window.__ol && window.__ol.asked, null, { timeout: 30_000 }).catch(() => { throw new Error("the phone's map was never asked for"); });
  };
  const ol = (fn) => page.evaluate(fn);

  await step(p, "ski", "Skiing opens light in the app: little goes to the phone's map before it shows, the rest right after", async () => {
    await load();
    await page.waitForFunction(() => window.tfSkiData && window.tfSkiData.routes && window.tfSkiData.routes.some((r) => r.layers), null, { timeout: 30_000 });
    await wait(3500);
    const before = await ol(() => window.__ol.before);
    if (before > 800_000) throw new Error(`${Math.round(before / 1000)} KB went to the phone's map before it showed`);
    await ol(() => window.__ol.answer(true));
    await page.waitForFunction(() => window.__ol.after > window.__ol.before / 2, null, { timeout: 10_000 }).catch(() => { throw new Error("the trails further out never followed"); });
    return `${Math.round(before / 1000)} KB before`;
  });

  await step(p, "ski", "Skiing's second opening: the phone's map is asked for at once, at the last place, and the page paints little under it", async () => {
    await ol(() => sessionStorage.setItem("olLate", "1"));
    await ol(() => sessionStorage.removeItem("tf:loadAt"));   // as the app started again
    await load();
    const t = await ol(() => ({ knew: window.__ol.knew, at: window.__ol.at }));
    if (t.knew) throw new Error("the phone's map waited for the app's list");
    if (Math.abs(t.at[0] - AT[0]) > 0.01 || Math.abs(t.at[1] - AT[1]) > 0.01) throw new Error(`it opened at ${t.at.slice(0, 2)}, not where the last opening was`);
    await wait(2000);
    const paints = await ol(() => window.__ol.paints), late = Object.keys(paints).filter((k) => k !== "ski");
    if (late.length || (paints.ski || 0) > 4) throw new Error(`line layers painted in the first 1.7 s under the opening map: ${JSON.stringify(paints)}`);
    await ol(() => window.__ol.say());
    // The phone's map didn't draw: the page's own map stays, and paints a new line at once again.
    await ol(() => window.__ol.answer(false));
    await wait(300);
    const ok = await ol(() => new Promise((done) => {
      const c = L.canvas(), m = window.tfLeaflet, b = m.getCenter();
      const line = L.polyline([[b.lat - 0.01, b.lng - 0.01], [b.lat + 0.01, b.lng + 0.01]], { renderer: c, color: "#123456", weight: 6 }).addTo(m);
      setTimeout(() => {
        const d = c._container.getContext("2d").getImageData(0, 0, c._container.width, c._container.height).data;
        let hit = false; for (let i = 3; i < d.length && !hit; i += 4) hit = d[i] > 200;
        line.remove(); c.remove(); done(hit);
      }, 1000);
    }));
    if (!ok) throw new Error("a line added after the opening gave up wasn't painted");
  });
  // alex's recording, 2027-01-01 10:08 PM: on the tipped map a tap near the top is on ground far away. The page's own map
  // moved there, and the runs, lifts and gates on the screen vanished from the phone's map, which hadn't moved.
  await step(p, "ski", "Skiing in 3D: a tap far up the tipped map leaves the runs and lifts on it", async () => {
    await ol(() => { sessionStorage.removeItem("olLate"); sessionStorage.removeItem("tf:loadAt"); });
    await load();
    await page.waitForFunction(() => window.tfSkiData && window.tfSkiData.routes && window.tfSkiData.routes.some((r) => r.layers), null, { timeout: 30_000 });
    await wait(1000);
    await ol(() => window.__ol.answer(true));
    await page.waitForFunction(() => document.documentElement.classList.contains("tf-under"), null, { timeout: 10_000 });
    await wait(2500);
    const seen = () => ol(() => { const m = window.tfLeaflet, c = m.getCenter(); return { lat: c.lat, lng: c.lng, n: (window.__tm.trails.lines.match(/"Feature"/g) || []).length }; });
    const was = await seen();
    if (!was.n) throw new Error("no runs on the phone's map to start with");
    await ol(() => { const m = window.tfLeaflet, c = m.getCenter(); window.__tm.fire("moved", { lat: c.lat, lon: c.lng, zoom: m.getZoom() - 1, bearing: 0, pitch: 70 }); });
    await wait(1200);
    const at = await ol(() => {
      const map = document.getElementById("map"), c = window.tfLeaflet.getCenter();
      for (let y = 120; y < innerHeight / 2; y += 10) for (let x = 60; x < innerWidth; x += 30) {
        const e = document.elementFromPoint(x, y);
        if (e && (e === map || e.matches("#map .leaflet-pane, #map canvas, #map .leaflet-tile"))) { window.__tm.fire("tap", { open: -1, tapLat: c.lat + 1.2, tapLon: c.lng, x, y }); return [x, y]; }
      }
      const e = document.elementFromPoint(innerWidth / 2, 190); return e ? e.outerHTML.slice(0, 120) : "nothing";
    });
    if (!Array.isArray(at)) throw new Error("no spot of the map to tap: " + at);
    await wait(2500);
    const now = await seen();
    if (Math.abs(now.lat - was.lat) > 0.1) throw new Error(`the page's map went ${Math.round(Math.abs(now.lat - was.lat) * 111)} km away from what the phone shows`);
    if (now.n < was.n * 0.8) throw new Error(`${was.n} lines on the phone's map before the tap, ${now.n} after`);
    // With a popup at each tap the page's map does go there: twice in a row, and it comes back once the last one closes
    // (code review 2027-01-02). The lines stay on the phone's map all along.
    for (const n of [1, 2]) {
      const hit = await page.evaluate((n) => {
        const map = document.getElementById("map"), m = window.tfLeaflet, c = (window.__ol.home = window.__ol.home || m.getCenter());
        m.once("click", (e) => L.popup({ autoPan: false }).setLatLng(e.latlng).setContent("Test popup " + n).openOn(m));
        for (let y = 120; y < innerHeight / 2; y += 10) for (let x = 60; x < innerWidth; x += 30) {
          const e = document.elementFromPoint(x, y);
          if (e && (e === map || e.matches("#map .leaflet-pane, #map canvas, #map .leaflet-tile"))) { window.__tm.fire("tap", { open: -1, tapLat: c.lat + 1.2 + n / 100, tapLon: c.lng, x, y }); return true; }
        }
        return false;
      }, n);
      if (!hit) throw new Error("no spot of the map for tap " + n);
      await wait(1500);
      const pop = await ol(() => (document.querySelector(".leaflet-popup-content") || {}).textContent || "");
      if (pop !== "Test popup " + n) throw new Error(`tap ${n}'s popup isn't open ("${pop}")`);
      const on = await seen();
      if (Math.abs(on.lat - was.lat) < 0.5) throw new Error(`tap ${n}: the page's map isn't at its popup, this step needs another look`);
    }
    await ol(() => window.tfLeaflet.closePopup());
    await wait(1800);
    const back = await seen();
    if (Math.abs(back.lat - was.lat) > 0.1) throw new Error(`two popups far up the map, both closed: the page's map stayed ${Math.round(Math.abs(back.lat - was.lat) * 111)} km away`);
    if (back.n < was.n * 0.8) throw new Error(`${was.n} lines on the phone's map before two popups, ${back.n} after`);
  });
  // Same recording: zoomed out fast, the pins round Whistler vanished and "99+" took their place half a second later.
  await step(p, "ski", "Pins that become one count pin stay on the phone's map until the count pin is there", async () => {
    const bad = await ol(async () => {
      const m = window.tfLeaflet, W = (ms) => new Promise((r) => setTimeout(r, ms)), c = m.getCenter(), z = m.getZoom(), N = 13;
      const at = m.latLngToContainerPoint(c), mine = [];
      window.__tm.fire("moved", { lat: c.lat, lon: c.lng, zoom: z - 1, bearing: 0, pitch: 0 });   // seen from above
      await W(800);
      for (let i = 0; i < N; i++) mine.push(window.tfPinDot(m.containerPointToLatLng([at.x - 150 + (i % 5) * 70, at.y - 200 + Math.floor(i / 5) * 70]), { icon: "camp", c: "#0a7", title: "Test pin " + i, side: 28 }).on("click", () => {}).addTo(m));
      await W(2500);
      const sends = () => (window.__tm.layers || []).filter((l) => l.key === "pins").map((l) => JSON.parse(l.data).features);
      const n0 = sends().length, last = sends().at(-1) || [], had = last.filter((f) => /^Test pin/.test(f.properties.n)).length;
      if (had < 5) return `only ${had} of the test's pins reached the phone's map`;
      window.__tm.fire("moved", { lat: c.lat, lon: c.lng, zoom: z - 1 - 4, bearing: 0, pitch: 0 });
      await W(3000);
      const pt = mine[6].getLatLng(), after = sends().slice(n0);
      mine.forEach((l) => l.remove());
      if (!after.length) return "the pins weren't sent again after zooming out";
      // in every send since: the pin itself, or a count pin whose box holds it
      const there = (fs) => fs.some((f) => f.properties.n === "Test pin 6" || (f.properties.gb && ((b) => pt.lat >= b[0] - 1e-4 && pt.lat <= b[2] + 1e-4 && pt.lng >= b[1] - 1e-4 && pt.lng <= b[3] + 1e-4)(f.properties.gb.split(",").map(Number))));
      const gone = after.filter((fs) => !there(fs)).length;
      if (!after.at(-1).some((f) => f.properties.gb)) return "no count pin after zooming out";
      return gone ? `${gone} of ${after.length} sends had neither the pin nor its count pin` : "";
    });
    if (bad) throw new Error(bad);
  });
  // Recording of 2027-01-01 10:11 PM, Fishing: the red no-fishing area at Cougar Canyon, near the top of the tilted map,
  // went missing each time the map stopped. A closure stays on all the ground the phone shows.
  await step(p, "fish", "Fishing in 3D: a no-fishing area far up the tipped map stays when the map stops", async () => {
    const at = await ol(() => { const c = window.tfLeaflet.getCenter(); return [c.lat, c.lng]; });
    const box = (n) => { const [y, x] = [at[0] + n, at[1]]; return { b: [y, x - 0.02, y + 0.02, x + 0.02], g: [[Math.round(y * 1e4), Math.round((x - 0.02) * 1e4), 0, 400, 200, 0, 0, -400]] }; };   // as the file: first point, then steps
    await ctx.route(/data\/fishing\/zones\.json/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ zones: [
      { k: "noer", id: "a", n: "Near Ecological Reserve", ...box(0) }, { k: "noer", id: "b", n: "Far Ecological Reserve", ...box(0.35) }, { k: "noer", id: "d", n: "Furthest Ecological Reserve", ...box(0.75) }, { k: "noer", id: "c", n: "Gone Ecological Reserve", ...box(6) }] }) }));
    await ol(() => document.querySelector("#sportMenu [data-sport=fish]").click());
    await page.waitForFunction(() => document.getElementById("sport").value === "fish" && window.tfNative.isOpen(), null, { timeout: 20_000 }).catch(() => { throw new Error("Fishing didn't open on the phone's map"); });
    await wait(1500);
    const shown = (pitch) => page.evaluate(async ([y, x, pitch]) => {
      window.__tm.fire("moved", { lat: y, lon: x, zoom: 11, bearing: 0, pitch });
      await new Promise((r) => setTimeout(r, 2000));
      const out = []; window.tfLeaflet.eachLayer((l) => { if (l.options && l.options.closure && l.options.pane === "fishLines" && l.getLatLngs) out.push(+(Math.min(...l.getLatLngs().flat(3).map((q) => q.lat)) - y).toFixed(2)); });
      // and on the phone's map: their outlines among the lines it was sent
      const sent = []; for (const f of JSON.parse(window.__tm.trails.lines).features) { const g = f.geometry.coordinates.flat(Infinity).filter((q, i) => i % 2); const d = +(Math.min(...g) - y).toFixed(2); if ([0, 0.35, 0.75, 6].includes(d)) sent.push(d); }
      return [out.sort().join(), [...new Set(sent)].sort().join()];
    }, [...at, pitch]);
    const flat = await shown(0), tipped = await shown(70);
    if (flat[0] !== "0") throw new Error(`seen from above, areas at ${flat[0] || "none"} degrees north: only the near one was meant to show`);
    if (tipped[0] !== "0,0.35,0.75") throw new Error(`tipped, areas at ${tipped[0] || "none"} degrees north: a far one in view is missing`);
    if (tipped[1] !== "0,0.35,0.75") throw new Error(`tipped, the phone's map got the outlines of areas at ${tipped[1] || "none"} degrees north: a far one in view is missing`);
  });
  await ctx.close();
}
