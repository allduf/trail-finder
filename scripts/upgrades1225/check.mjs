// The four upgrades alex picked on 2026-12-25 ("All four", after the feature review of the shared features):
//  - Directions open in the app in every sport (they were Adventure moto's only, the other sports left for Google Maps).
//  - At this spot: the next 24 hours, asked for only once its row is opened.
//  - Two-finger measure: the height difference under the distance, and none when the heights can't be had.
//  - Recent searches in every sport's search box.
// Called by scripts/phone-test.mjs with its own helpers: upgrades1225Check({ phone, step, SITE, wait, SPORTS }).
// Every answer from outside is made up here.
import { deflateSync } from "node:zlib";

const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
// A terrain picture, 256 x 256: 1,000 m on its left half, 1,240 m on its right half.
function heights() {
  const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(data.length, 0); b.copy(o, 4); o.writeUInt32BE(crc(b), b.length + 4); return o; };
  const row = Buffer.alloc(1 + 256 * 3);
  for (let x = 0; x < 256; x++) { const v = 32768 + (x < 128 ? 1000 : 1240); row[1 + x * 3] = v >> 8; row[2 + x * 3] = v & 255; }
  const head = Buffer.alloc(13); head.writeUInt32BE(256, 0); head.writeUInt32BE(256, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(Buffer.concat(Array(256).fill(row)))), chunk("IEND", Buffer.alloc(0))]);
}

export async function upgrades1225Check({ phone, step, SITE, wait, SPORTS }) {
  if (!SPORTS.includes("mtb")) return;   // one page goes through every sport
  const p = await phone(), { page } = p, json = (r, body) => r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(body) }).catch(() => {});
  const net = { hours: 0, dem: true }, DEM = heights();
  try {
    await page.route(/valhalla1\.openstreetmap\.de\/route/, (r) => json(r, { trip: { summary: { length: 32, time: 1440 }, legs: [{ shape: "_kbvaBxytmhF_ibE_ibE", summary: { length: 32, time: 1440 },
      maneuvers: [{ type: 1, instruction: "Drive north.", begin_shape_index: 0, end_shape_index: 1, time: 1440, street_names: ["Test Road"] }, { type: 4, instruction: "Arrive.", begin_shape_index: 1, end_shape_index: 1, time: 0 }] }] } }));
    await page.route(/elevation-tiles-prod\/terrarium/, (r) => (net.dem ? r.fulfill({ status: 200, contentType: "image/png", headers: cors, body: DEM }) : r.abort()).catch(() => {}));
    await page.route("**/data/wx/blend/**", (r) => r.fulfill({ status: 404, body: "" }).catch(() => {}));
    await page.route(/open-meteo\.com\/v1\/forecast/, (r) => {
      const q = new URL(r.request().url()).searchParams;
      if (/temperature_2m_max/.test(q.get("daily") || "") && q.get("forecast_days") === "3" && !q.get("hourly")) {   // the card's three days
        const daily = { time: [0, 1, 2].map((i) => new Date(Date.now() - 8 * 3600e3 + i * 864e5).toISOString().slice(0, 10)) };
        for (const n of q.get("daily").split(",")) for (const m of (q.get("models") || "").split(",")) daily[m ? `${n}_${m}` : n] = daily.time.map((d) => (n === "sunrise" ? `${d}T08:07` : n === "sunset" ? `${d}T16:15` : 1));
        return json(r, { latitude: 50.1, longitude: -122.9, elevation: 680, utc_offset_seconds: -28800, timezone: "America/Vancouver", daily });
      }
      const names = (q.get("hourly") || "").split(","), mine = names.includes("snowfall") && q.get("forecast_days") === "2" && !q.get("daily");
      if (!mine) return r.fallback();
      net.hours++;
      const d0 = Date.parse(new Date(Date.now() - 8 * 3600e3).toISOString().slice(0, 10) + "T00:00Z"), time = Array.from({ length: 48 }, (_, i) => new Date(d0 + i * 3600e3).toISOString().slice(0, 16)), hourly = { time };
      const val = { weather_code: 73, temperature_2m: -4, precipitation: 0.6, snowfall: 0.8, wind_speed_10m: 12 };
      for (const n of names) for (const m of (q.get("models") || "").split(",")) hourly[m ? `${n}_${m}` : n] = time.map(() => val[n]);
      return json(r, { latitude: 50.1, longitude: -122.9, elevation: 680, utc_offset_seconds: -28800, timezone: "America/Vancouver", hourly });
    });
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(500);
    await page.keyboard.press("Escape").catch(() => {});
    const sport = async (s) => {
      await page.evaluate((s) => { try { localStorage.setItem("tf:map3d", "false"); } catch {} const el = document.getElementById("sport"); el.value = s; el.dispatchEvent(new Event("change")); }, s);
      await page.waitForFunction((s) => (s === "mtb" ? !/\bsport-(ski|hunt|fish|moto|hike)\b/.test(document.body.className) : document.body.classList.contains("sport-" + s)), s, { timeout: 20_000 });
      await page.evaluate(() => { if (document.querySelector("#map.is3d")) document.getElementById("btn3d").click(); });
      await wait(500);
    };
    const all = ["mtb", "ski", "hike", "hunt", "fish", "moto"];

    await step(p, "upgrades", "Directions open in the app in every sport, and close with the sport", async () => {
      await page.evaluate(() => { window.tfRiskOk = async () => true; });
      for (const s of all) {
        await sport(s);
        if (await page.evaluate(() => !document.querySelector(".go-sheet").hidden)) throw new Error(`${s}: the sheet of the sport before still shows`);
        await page.evaluate(() => {
          const d = document.createElement("dialog"); d.id = "t-dlg";
          d.innerHTML = '<h3>Test Lot</h3><a href="https://www.google.com/maps/dir/?api=1&destination=50.32000,-122.80000" target="_blank">Directions</a>';
          document.body.append(d); d.showModal(); d.querySelector("a").click();
        });
        await page.waitForFunction(() => { const b = document.querySelector(".go-sheet:not([hidden]) [data-start]"); return b && !b.disabled; }, null, { timeout: 8000 }).catch(() => { throw new Error(`${s}: no route in the app after a tap on Directions`); });
        const r = await page.evaluate(() => { const d = document.getElementById("t-dlg"), o = { open: d.open, t: document.querySelector(".go-sheet").textContent.replace(/\s+/g, " ") }; d.remove(); return o; });
        if (r.open) throw new Error(`${s}: the card the link was in still covers the sheet`);
        if (!/Test Lot/.test(r.t)) throw new Error(`${s}: the sheet doesn't name the place`);
        if ((s === "moto") !== /Moto/.test(r.t) || (s === "moto") === /Drive /.test(r.t)) throw new Error(`${s}: the ways to travel read "${r.t.slice(0, 200)}"`);
        if (!/Not checked for/.test(r.t)) throw new Error(`${s}: nothing says what the directions don't check`);
        if (!/ends about .+ from the place/.test(r.t)) throw new Error(`${s}: the route ends far from the place and the sheet doesn't say so`);
      }
      // Going back (Escape, the iPhone's swipe, the browser's back) closes Directions and nothing under it
      await sport("mtb");
      const open = () => page.evaluate(() => window.tfGo.to({ lat: 50.32, lon: -122.8, name: "Test Lot" })), shut = () => page.evaluate(() => document.querySelector(".go-sheet").hidden);
      await page.evaluate(() => { window.__esc = 0; document.addEventListener("keydown", (e) => { if (e.key === "Escape") window.__esc++; }); });
      await open(); await page.keyboard.press("Escape");
      if (!(await shut())) throw new Error("Escape doesn't close Directions");
      if (await page.evaluate(() => window.__esc)) throw new Error("the Escape that closes Directions also reaches the trail's card behind it");
      await open();
      if (!(await page.evaluate(() => window.tfBackSwipe.can() && window.tfBackSwipe.el().matches(".go-sheet")))) throw new Error("a swipe back moves the panel under Directions");
      await page.evaluate(() => window.tfBackSwipe.go());
      if (!(await shut())) throw new Error("a swipe back leaves Directions open");
      // A link that says Drive opens on Drive, whatever was picked last
      await page.evaluate(() => { localStorage.setItem("tf:goMode", "walk"); const a = document.createElement("a"); a.href = "https://maps.apple.com/?daddr=50.32,-122.80&dirflg=d"; document.body.append(a); a.click(); a.remove(); });
      if (!(await page.evaluate(() => !!document.querySelector(".go-sheet .on[data-mode=drive]")))) throw new Error("a Drive link opens on Walk");
      await page.evaluate(() => { localStorage.removeItem("tf:goMode"); window.tfGo.close(); });
      // Walking uses trails: the risk line, and what isn't checked
      await sport("ski");
      await page.evaluate(() => window.tfGo.to({ lat: 50.32, lon: -122.8, name: "Test Hut" }));
      await page.click(".go-sheet [data-mode=walk]");
      await page.waitForFunction(() => /avalanche terrain/.test(document.querySelector(".go-sheet").textContent) && document.querySelector(".go-sheet .tf-risk-line"), null, { timeout: 8000 }).catch(() => { throw new Error("Skiing, Walk: no line on avalanche terrain, or no risk line"); });
      await page.evaluate(() => { localStorage.removeItem("tf:goMode"); window.tfGo.close(); });
    }, 300);

    await step(p, "upgrades", "Recent searches show in every sport's empty box, and Clear forgets them", async () => {
      await page.evaluate(() => { localStorage.removeItem("tf:recentPlaces"); window.tfPlaceSearch.remember({ name: "Test Town", sub: "Town · BC · 12 km away", ic: "📍", lat: 50.32, lon: -122.8 }); window.tfPlaceSearch.remember({ name: "Other sport's own", lat: 50, lon: -122 }, { hike: "x" }); });
      await page.evaluate(() => { const l = JSON.parse(localStorage.getItem("tf:recentPlaces")); l[0].sport = "none"; localStorage.setItem("tf:recentPlaces", JSON.stringify(l)); });
      const BOX = { ski: ["#skFind", "#skPlaces"], hike: ["#hikePane > .ps-box input", "#hikePane > .ps-box ul"], hunt: ["#huntPane > .ps-box input", "#huntPane > .ps-box ul"], fish: ["#fishPane > .ps-box input", "#fishPane > .ps-box ul"], moto: ["#motoPane > .ps-box input", "#motoPane > .ps-box ul"] };
      for (const [s, [box, list]] of Object.entries(BOX)) {
        await sport(s);
        await page.evaluate((b) => { const i = document.querySelector(b); i.blur(); i.dispatchEvent(new Event("focus")); }, box);
        await wait(150);
        const t = await page.evaluate((l) => document.querySelector(l).textContent.replace(/\s+/g, " "), list);
        if (!/Recent searches/.test(t) || !/Test Town/.test(t)) throw new Error(`${s}: the empty box shows "${t.slice(0, 80)}"`);
        if (/12 km/.test(t)) throw new Error(`${s}: a distance from an earlier spot shows`);
        if (/Other sport/.test(t)) throw new Error(`${s}: another sport's own search shows`);
        await page.evaluate(() => document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
        if (await page.evaluate((l) => document.querySelector(l).children.length, list)) throw new Error(`${s}: the list stays after a tap elsewhere`);
      }
      // The search at the bottom of the map: the sheet comes up with the box in view, not under the sheet's title
      await sport("hike");
      await page.evaluate(() => document.getElementById("peekSearch").click());
      await page.waitForFunction(() => { const i = document.activeElement, b = i.getBoundingClientRect(); return i.matches("#hikePane .ps-in") && document.elementFromPoint(b.left + 60, b.top + b.height / 2) === i; }, null, { timeout: 4000 })
        .catch(() => { throw new Error("the search box is hidden after a tap on Search on the map"); });
      await sport("moto");
      // What a sport keeps for itself is found again after going through other sports
      await page.evaluate(() => window.tfPlaceSearch.remember({ name: "Moto's own", lat: 50, lon: -122 }, { find: "x" }));
      if (!(await page.evaluate(() => JSON.parse(localStorage.getItem("tf:recentPlaces"))[0].sport === "moto"))) throw new Error("a search is kept under the wrong sport");
      // One picked goes there, and Clear empties the list
      await page.evaluate(([b, l]) => { document.querySelector(b).dispatchEvent(new Event("focus")); [...document.querySelectorAll(l + " [data-i]")].find((b) => /Test Town/.test(b.textContent)).click(); }, BOX.moto);
      await wait(400);
      const c = await page.evaluate(() => { const c = window.tfLeaflet.getCenter(); return [c.lat, c.lng]; });
      if (Math.abs(c[0] - 50.32) + Math.abs(c[1] + 122.8) > 0.2) throw new Error(`a recent search picked: the map is at ${c}`);
      await page.evaluate(([b, l]) => { document.querySelector(b).dispatchEvent(new Event("focus")); document.querySelector(l + " [data-forget]").click(); }, BOX.moto);
      if (await page.evaluate((l) => /Test Town/.test(document.querySelector(l).textContent), BOX.moto[1])) throw new Error("Clear doesn't empty the list");
      if (!(await page.evaluate(() => /Other sport/.test(localStorage.getItem("tf:recentPlaces"))))) throw new Error("Clear in one sport forgot another sport's own searches");
    }, 300);

    await step(p, "upgrades", "At this spot: the next 24 hours, asked for only when opened", async () => {
      await page.evaluate(() => {
        const P = window.tfPointInfo, d = document.createElement("div"); d.id = "t-spot"; d.style.cssText = "position:fixed;inset:60px 10px auto;z-index:5000;background:#fff"; document.body.append(d);
        P.fill(d, 50.1163, -122.9574, { fire: false });
      });
      await page.waitForSelector("#t-spot .pi-hours summary", { timeout: 15_000 });
      if (net.hours) throw new Error("the hours are asked for before the row is opened");
      await page.click("#t-spot .pi-hours summary");
      await page.waitForSelector("#t-spot .pi-hrs li", { timeout: 8000 });
      const r = await page.evaluate(() => ({ n: document.querySelectorAll("#t-spot .pi-hrs li").length, one: document.querySelector("#t-spot .pi-hrs li").textContent.replace(/\s+/g, " "), now: new Date().getHours(), wide: document.documentElement.scrollWidth > innerWidth + 1 }));
      await page.evaluate(() => document.getElementById("t-spot").remove());
      if (r.n !== 24) throw new Error(`${r.n} hours show`);
      if (r.wide) throw new Error("the row of hours makes the page wider than the phone");
      if (!/^\d+ [ap]\.m\.-4°Snow0\.8 cm snowWind 12 km\/h$/.test(r.one)) throw new Error(`the first hour reads "${r.one}"`);
      const want = await page.evaluate(() => { const h = new Date(Date.now() - 8 * 3600e3).getUTCHours(); return `${h % 12 || 12} ${h < 12 ? "a.m." : "p.m."}`; });
      if (!r.one.startsWith(want)) throw new Error(`the row starts at "${r.one.slice(0, 8)}", not ${want}`);
    }, 200);

    await step(p, "upgrades", "Two-finger measure: the height difference, and none without the heights", async () => {
      const r = await page.evaluate(async () => {
        const at = (x, y) => { const n = 4096, la = Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))); return { lat: (la * 180) / Math.PI, lng: (x / n) * 360 - 180 }; };
        const a = at(650.25, 1390.5), b = at(650.75, 1390.5), F = window.tfFingers;
        return [await F.rise(a, b), await F.rise(a, at(650.3, 1390.6))];
      });
      if (r[0] !== "about 240 m height difference" || r[1] !== "about the same height") throw new Error(`the height reads ${JSON.stringify(r)}`);
      // On the screen: two fingers held for a second
      await sport("mtb");
      await page.evaluate(() => { window.tfLeaflet.setView([50.1163, -122.9574], 11, { animate: false }); });
      // Plain events carrying the fingers: Safari's engine lets no page make a Touch ("Illegal constructor", 2026-12-26).
      const hold = (up) => page.evaluate(async (up) => {
        const el = document.querySelector("#map .leaflet-map-pane"), pt = (identifier, clientX, clientY) => ({ identifier, target: el, clientX, clientY, pageX: clientX, pageY: clientY }), two = [pt(1, 60, 260), pt(2, 330, 300)];
        const fire = (type, touches) => el.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { touches, targetTouches: touches, changedTouches: two }));
        fire("touchstart", two); await new Promise((ok) => setTimeout(ok, 1500));
        const t = document.querySelector(".fm-label");
        for (let i = 0; up && i < 40 && !t.querySelector("small"); i++) await new Promise((ok) => setTimeout(ok, 100));   // a slow test computer
        const b = t.getBoundingClientRect(), o = { t: t.innerText.replace(/\s+/g, " "), in: b.left >= 0 && b.right <= innerWidth && b.top >= 0 };
        fire("touchend", []); return o;
      }, up);
      const on = await hold(true);
      if (!/^[\d.]+ km straight line about (the same height|240 m height difference)$/.test(on.t) || !on.in) throw new Error(`two fingers held: ${JSON.stringify(on)}`);
      net.dem = false;
      await page.evaluate(() => { window.tfLeaflet.setView([51.4, -120.2], 11, { animate: false }); }); await wait(3000);
      const off = await hold(false);
      if (!/^[\d.]+ km straight line$/.test(off.t)) throw new Error(`with no heights the line reads "${off.t}"`);
    }, 200);
  } finally { await p.ctx.close().catch(() => {}); }
}
