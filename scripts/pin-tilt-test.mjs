// Pins and names on native 3D's tilted, turned map (alex 2026-12-18, iPhone native 3D at Niseko, screen recording: count
// pins "5" and "3" on top of each other and on a red pin, "Niseko Moiwa Ski Resort" on top of a pin; Japan report R5, R6).
// The page laid the pins out on the flat map, seen from straight above and not turned, with 1.45x room: the tilted map
// brings the far ground much closer together than that, and shows ground past the flat map's edges, never laid out at all.
// Run by phone-test.mjs (pinTiltCheck) with the app's stand-in: a crowd of stand-in pins and names round Niseko, the native
// map "moved" to a few cameras, and what the page sends to native 3D put on that camera's screen here, with a projection
// of its own (tfNativeCam and pin-spread.js's are what's tested). Fails when two pins, or a name and a pin, cover each other,
// when a pin in view is neither sent nor inside a sent count pin's box (pins by the skyline went with a count pin placed
// past it), and when a chip's picture went with a gate that was left out (review of the fix, 2026-12-22).

export const TILT_CAMS = [
  { zoom: 11, pitch: 60, bearing: 0 }, { zoom: 11, pitch: 60, bearing: 75 }, { zoom: 11.45, pitch: 72, bearing: 200 },
  { zoom: 12.4, pitch: 55, bearing: 310 }, { zoom: 10.6, pitch: 0, bearing: 0 }, { zoom: 11.4, pitch: 0, bearing: 140 },
  { zoom: 11, pitch: 76, bearing: 0 }, { zoom: 12, pitch: 72, bearing: 180 },
];
const AT = { lat: 42.86, lon: 140.68 };

// In the page: the stand-in pins and names (two of each kind of pin: canvas and html), about 1 km apart and closer.
export function pinTiltAdd({ at }) {
  const L = window.L, map = window.tfLeaflet, lay = (window.__tilt = L.layerGroup().addTo(map));
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // Three gates that look the same, the first on a pin.
  const chip = (ll, cls, text, title, o) => { const n = L.marker(ll, { icon: L.divIcon({ className: "", html: `<span class="${cls}" style="display:inline-flex;font:700 11px/1.25 system-ui;padding:2px 8px;white-space:nowrap;background:#1d2b3a;color:#fff">${text}</span>`, iconSize: [0, 0], iconAnchor: [0, 0] }), title, ...o }); n.on("click", () => {}); lay.addLayer(n); };
  const on = window.tfPinDot([at.lat - 0.02, at.lon - 0.03], { icon: "sled", c: "#c2255c", title: "Tilt gate pin" });
  on.on("click", () => {}); lay.addLayer(on);
  [[-0.02, -0.03], [-0.03, 0.03], [0.02, 0.03]].forEach(([a, b], i) => chip([at.lat + a, at.lon + b], "sc-gate", "GATE", `Tilt gate ${i}`));
  // (the last 90 far to the north, out past the skyline)
  for (let i = 0; i < 180; i++) {
    const far = i >= 90, ll = far ? [at.lat + 0.3 + rnd() * 2.4, at.lon + (rnd() - 0.5) * 2] : [at.lat + (rnd() - 0.5) * 0.5, at.lon + (rnd() - 0.5) * 0.6], title = `Tilt ${i}`;
    const m = i % 2 ? window.tfPinDot(ll, { icon: "sled", c: "#c2255c", title }) : L.marker(ll, { icon: L.divIcon({ className: "", html: window.tfPin("camera", { cls: "wc-pin bc" }), iconSize: [30, 30], iconAnchor: [15, 15] }), title });
    m.on("click", () => {}); lay.addLayer(m);
    if (far || i % 6) continue;
    // A name a little way off the pin, as a resort's by its webcam.
    chip([ll[0] + 0.004, ll[1]], "jr-pin", `Tilt Ski Resort ${i}`, `Tilt Ski Resort ${i}`, { n: i });
  }
}

// In the page: the native map moved to this camera; what it was last sent, on its screen. Returns the problems.
export async function pinTiltProbe({ cam, at }) {
  const tm = window.__tm, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  tm.fire("moved", { lat: at.lat, lon: at.lon, zoom: cam.zoom, pitch: cam.pitch, bearing: cam.bearing, hand: true });
  await wait(1500);
  // The first camera's pins wait for their pictures (native-pins.js), and a busy computer still drew them after 1.5 s: read
  // once they're in, at most 3 s more (phone check of PR 1566, 2026-12-31). A pin that never comes still fails.
  for (let i = 0; i < 30 && window.tfNativePinsBusy && window.tfNativePinsBusy(); i++) await wait(100);
  let data = null;
  for (const o of [...tm.opens, ...(tm.layers || [])]) { const d = o.key === "pins" ? o.data : o.pins || (o.layers && o.layers.pins); if (d) data = d; }
  if (!data) return { err: "no pins were sent to native 3D" };
  // MapLibre's camera over flat ground: a 36.87 degree field of view, 512 px tiles.
  const R = Math.PI / 180, W = innerWidth, H = innerHeight, far = H / 2 / Math.tan(18.435 * R), world = 512 * 2 ** cam.zoom;
  const merc = (lat, lon) => [((lon + 180) / 360) * world, ((1 - Math.asinh(Math.tan(lat * R)) / Math.PI) / 2) * world];
  const c = merc(at.lat, at.lon), b = cam.bearing * R, p = cam.pitch * R, pins = [], names = [];
  const feats = JSON.parse(data).features, bad = [];
  const spot = (lat, lon) => {
    const q = merc(lat, lon), dx = q[0] - c[0], dy = q[1] - c[1];
    const right = dx * Math.cos(b) + dy * Math.sin(b), ahead = dx * Math.sin(b) - dy * Math.cos(b), deep = far + ahead * Math.sin(p);
    return deep <= 0 ? null : { deep, x: W / 2 + (right * far) / deep, y: H / 2 - (ahead * Math.cos(p) * far) / deep };
  };
  for (const f of feats) {
    const q = spot(f.geometry.coordinates[1], f.geometry.coordinates[0]);
    if (!q || q.x < 0 || q.x > W || q.y < 0 || q.y > H) continue;
    const { x, y, deep } = q;
    const k = 0.5 + (0.5 * far) / deep, n = f.properties.n || "", name = /^Tilt (Ski Resort|gate \d)/.test(n), side = f.properties.gb ? 34 : 28;
    (name ? names : pins).push({ n, x, y, w: (name ? (/gate/.test(n) ? 40 : 100) : side) * k, h: (name ? 18 : side) * k });
  }
  const hit = (a, z) => Math.abs(a.x - z.x) < (a.w + z.w) / 2 - 1 && Math.abs(a.y - z.y) < (a.h + z.h) / 2 - 1;
  const out = { pins: pins.length, names: names.length, bad, lost: [], noPic: [] };
  const sent = new Set(feats.map((f) => f.properties.n)), boxes = feats.filter((f) => f.properties.gb).map((f) => f.properties.gb.split(",").map(Number));
  window.__tilt.eachLayer((l) => {
    const n = l.options.title, a = l.getLatLng(), q = spot(a.lat, a.lng);
    if (/^Tilt (Ski Resort|gate \d)/.test(n) || !q || q.deep > 5 * far || q.x < 20 || q.x > W - 20 || q.y < 20 || q.y > H - 20 || sent.has(n)) return;
    if (!boxes.some((g) => a.lat >= g[0] - 2e-5 && a.lng >= g[1] - 2e-5 && a.lat <= g[2] + 2e-5 && a.lng <= g[3] + 2e-5)) out.lost.push(n);
  });
  const pics = new Set(feats.filter((f) => f.properties.pic).map((f) => f.properties.pk));
  for (const f of feats) if (f.properties.pk && !pics.has(f.properties.pk)) out.noPic.push(f.properties.n);
  pins.forEach((a, i) => { for (const z of pins.slice(i + 1)) if (hit(a, z)) out.bad.push(`"${a.n}" on "${z.n}"`); });
  names.forEach((a, i) => { for (const z of pins.concat(names.slice(i + 1))) if (hit(a, z)) out.bad.push(`the name "${a.n}" on "${z.n}"`); });
  return out;
}

// All the cameras, on a page with native 3D open: the problems in plain words. at, cams: Skiing at Niseko, or another sport
// where it has pins of its own (alex 2026-12-23, iPhone native 3D in Fishing at Squamish: two fish pins on each other).
export async function pinTiltProblems(page, at = AT, cams = TILT_CAMS) {
  const problems = [];
  await page.evaluate(pinTiltAdd, { at });
  for (const cam of cams) {
    const r = await page.evaluate(pinTiltProbe, { cam, at }), what = `zoom ${cam.zoom}, tilted ${cam.pitch}, turned ${cam.bearing}`;
    if (r.err) { problems.push(`${what}: ${r.err}`); continue; }
    if (r.pins < 4) problems.push(`${what}: only ${r.pins} pins on the screen, nothing to check`);
    if (r.lost.length) problems.push(`${what}: ${r.lost.length} pins in view not sent, nor in a count pin (${r.lost.slice(0, 3).join(", ")})`);
    if (r.noPic.length) problems.push(`${what}: sent with no picture: ${r.noPic.slice(0, 3).join(", ")}`);
    if (r.bad.length) problems.push(`${what}: ${r.bad.length} on top of each other (${r.bad.slice(0, 2).join(", ")})`);
  }
  await page.evaluate(() => { window.__tilt.remove(); });
  return problems;
}

// The same screenshot: a fish pin half under the Key button, and Key white there but dark in Skiing. In the page, in the sport
// that's on: Key's colours are the app's own (light or dark), and a pin on the flat map whose spot is under Key, or half
// under it, shows beside it. Then the same with native 3D open, if it is.
export async function keyButtonProblems() {
  const L = window.L, map = window.tfLeaflet, out = [], wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = [...document.querySelectorAll("details.legend, .fs-keybtn, .hk-keybtn, .hn-keybtn, .mt-keybtn")].find((e) => e.getBoundingClientRect().width);
  if (!key) return ["no Key button on the map"];
  const look = (e) => { const s = getComputedStyle(e); return `${s.backgroundColor}, words ${s.color}`; };
  const own = document.createElement("div");
  own.style.cssText = "background:var(--glass);color:var(--fg);position:fixed;left:-99px"; document.body.append(own);
  if (look(key) !== look(own)) out.push(`Key is ${look(key)}, the app's own colours are ${look(own)}`);
  own.remove();
  const mr = map.getContainer().getBoundingClientRect(), btns = [["Key", key]], loc = document.getElementById("locate");
  if (loc && loc.getBoundingClientRect().width && getComputedStyle(loc).position === "fixed") btns.push(["My location", loc]);
  // (Skiing in Japan: a snow depth pin sat half under Japanese at Niseko, phone test 7, 2027-01-01)
  const jp = document.getElementById("jpBtn");
  if (jp && jp.getBoundingClientRect().width) btns.push(["Japanese", jp]);
  // Pins whose spots are at these places on the screen: how far what shows for them (each, or their count pin) is under a button.
  const under = async (what, at, then) => {
    const V = window.tfPinSpread.view && window.tfPinSpread.view(), ms = [];
    for (const [x, y] of at) {
      const m = window.tfPinDot(map.containerPointToLatLng(V ? V.from({ x, y }) : [x - mr.left, y - mr.top]), { icon: "fish", c: "#1c7ed6", title: "Key test pin" });
      m.on("click", () => {}); m.addTo(map); ms.push(m);
    }
    if (then) { await wait(300); then(); }
    await wait(700);
    const show = [];
    for (const m of ms) if (!window.tfPinSpread.hidden(m)) show.push([window.tfPinSpread.spot(m), 28]);
    if (show.length < ms.length) map.eachLayer((l) => { if (l.options.tfGroupPin) show.push([l.getLatLng(), 34]); });
    if (!show.length) out.push(`${what}: nothing shows`);
    for (const [ll, side] of show) {
      const p = map.latLngToContainerPoint(ll), q = V ? V.to(p) : { x: p.x + mr.left, y: p.y + mr.top };
      for (const [n, el] of btns) {
        const k = el.getBoundingClientRect(), over = Math.min((k.width + side) / 2 - Math.abs(q.x - (k.left + k.right) / 2), (k.height + side) / 2 - Math.abs(q.y - (k.top + k.bottom) / 2));
        if (over > 1) out.push(`${what} sits ${Math.round(over)} px under ${n}${V ? " in native 3D" : ""}`);
      }
    }
    ms.forEach((m) => m.remove());
    await wait(150);
  };
  for (const [n, el] of btns) {
    const k = el.getBoundingClientRect(), x = (k.left + k.right) / 2, y = (k.top + k.bottom) / 2, out1 = n === "Key" ? -1 : 1;
    await under(`a pin on ${n}'s middle`, [[x, y]]);
    await under(`a pin at ${n}'s outer low corner`, [[x + 13 * out1, y + 13]]);
    await under(`a pin at ${n}'s top edge`, [[x, y - k.height / 2]]);
    await under(`two pins on ${n}`, [[x - 8, y], [x + 8, y - 6]]);
    await under(`a count pin on ${n}`, [[x, y], [x - 6, y], [x, y - 6], [x + 6, y]]);
  }
  // The phone's sheet raised by 60 px takes the buttons up with it: over a pin that was clear of them.
  const app = document.querySelector(".app"), was = app && app.style.getPropertyValue("--sheet-vis");
  if (btns.length > 1 && was) {
    const k = key.getBoundingClientRect();
    await under("a pin the sheet brought Key over", [[(k.left + k.right) / 2, (k.top + k.bottom) / 2 - 60]], () => app.style.setProperty("--sheet-vis", `${parseFloat(was) + 60}px`));
    app.style.setProperty("--sheet-vis", was); await wait(500);
  }
  // Key opened lifts its button: over a pin that was clear of it (second review, 2026-12-23).
  const isBox = key.matches("details"), press = isBox ? key.querySelector("summary") : key, up = async () => { press.click(); await wait(500); };
  if (!(isBox ? key.open : key.getAttribute("aria-expanded") === "true")) {
    await up();
    const k = press.getBoundingClientRect();
    await up();
    if (k.width && k.top > 80) {
      if (isBox) btns[0][1] = press;   // (open, the whole box is the details)
      await under("a pin the opened Key's button came over", [[(k.left + k.right) / 2, (k.top + k.bottom) / 2]], () => press.click());
      btns[0][1] = key;
      await up();
    }
  }
  // A short phone: My location right under Japanese (code review 2027-01-01: a pin went back and forth between the two).
  const both = [{ x: 308, y: 115, w: 110, h: 38, left: false, down: true }, { x: 337, y: 176, w: 52, h: 52, left: false }];
  const B0 = { x: 45, y: 530, w: 60, h: 40, left: true };
  let stuck = 0, high = 0, low = 0;
  for (let x = 240; window.tfPinLayout && x < 360; x += 7) for (let y = 78; y < 215; y += 7) {
    const items = [{ x, y, w: 28, h: 28 }];
    items.avoid = both;
    const s = (window.tfPinLayout(items, new Set(), (m) => m.join()).want[0] || {}).shift || { dx: 0, dy: 0 };
    if (both.some((a) => Math.min((a.w + 28) / 2 - Math.abs(x + s.dx - a.x), (a.h + 28) / 2 - Math.abs(y + s.dy - a.y)) > 1)) stuck++;
    if (y > 96 && y + s.dy < 90) high++;
    if (s.dy > 0 && y + s.dy > both[1].y) low++;
  }
  // The same for a full ring of 12 over Key or My location alone, and no pin is sent up over Japanese to the row at the top.
  for (let i = 0; window.tfPinLayout && i < 240; i++) {
    const items = Array.from({ length: 12 }, (_, k) => ({ x: B0.x - 60 + (i % 16) * 8 + (k % 3), y: B0.y - 60 + Math.floor(i / 16) * 8 + Math.floor(k / 3), w: 28, h: 28 }));
    items.avoid = [B0];
    const { want } = window.tfPinLayout(items, new Set([items.map((_, k) => k).join()]), (m) => m.join());
    if (want.some((w, k) => { const s = (w && w.shift) || { dx: 0, dy: 0 }; return Math.min((B0.w + 28) / 2 - Math.abs(items[k].x + s.dx - B0.x), (B0.h + 28) / 2 - Math.abs(items[k].y + s.dy - B0.y)) > 1; })) stuck++;
  }
  if (stuck) out.push(`${stuck} pins or rings stay under Key, Japanese or My location`);
  if (high) out.push(`${high} pins go up over Japanese, into the row at the top`);
  for (let i = 0; window.tfPinLayout && i < 100; i++) {   // (Key with Japanese on the map: up or sideways, never down)
    const items = [{ x: 10 + (i % 10) * 8, y: 510 + Math.floor(i / 10) * 5, w: 28, h: 28 }];
    items.avoid = [B0, both[0]];
    if (((window.tfPinLayout(items, new Set(), (m) => m.join()).want[0] || {}).shift || { dy: 0 }).dy > 0) low++;
  }
  if (low) out.push(`${low} pins go down behind the sheet from under Key or My location`);
  // An opened ring beside a button: none of its pins under it, also the ones that were clear before it moved.
  const lay = window.tfPinLayout, sig = (m) => m.join(), B = { x: 352, y: 530, w: 52, h: 52, left: false };
  let bad = 0;
  for (let i = 0; lay && i < 400; i++) {
    const a = i * 2.4, r = 25 + (i % 40), x = B.x + r * Math.cos(a), y = B.y + r * Math.sin(a);
    const items = [[0, 0], [9, -2], [3, 12]].map(([p, q]) => ({ x: x + p, y: y + q, w: 28, h: 28 }));
    items.avoid = [B];
    const { want } = lay(items, new Set(["0,1,2"]), sig);
    const over = want.some((w, j) => { const s = (w && w.shift) || { dx: 0, dy: 0 }; return Math.min(40 - Math.abs(items[j].x + s.dx - B.x), 40 - Math.abs(items[j].y + s.dy - B.y)) > 8; });
    const far = want.every((w) => !w || !w.shift || Math.hypot(w.shift.dx, w.shift.dy) < 40);
    if (over && !far) bad++;
  }
  if (bad) out.push(`${bad} of 400 opened rings moved off a button and still have a pin under it`);
  // Fishing zoomed out: after a pan its pins, made anew, all showed for a moment before the count pins took them in.
  if (key.matches(".fs-keybtn")) {
    const c = map.getCenter(), z = map.getZoom(), hid = () => { let n = 0; map.eachLayer((l) => { if (window.tfPinSpread.hidden(l)) n++; }); return n; };
    map.setView([49.7, -122.9], 9, { animate: false }); await wait(900);
    const before = hid(); map.panBy([20, 0], { animate: false });
    const after = hid();
    if (before > 10 && after < before / 2) out.push(`a pan shows Fishing's pins on top of each other for a moment (${before} in count pins before, ${after} right after)`);
    if (before <= 10) out.push(`only ${before} pins in count pins at zoom 9 at Squamish, nothing to check`);
    map.setView(c, z, { animate: false }); await wait(500);
  }
  return out;
}

// Japan pass 2026-12-22, on the flat map (iPhone size, live site): a snow station's depth ("21 cm (+1)") stayed over the
// count pin its own pin had gone into (Furano's "9", Hakuba's "5"), and resort names covered the pins beside their lifts
// (Happo One, Goryu, Tsugaike). In the page, on the flat map: stand-in pins at one spot, one with its label; then a pin
// on each Hakuba resort's own spot (names left out where the resort data didn't load).
export async function flatNamesProblems() {
  const L = window.L, map = window.tfLeaflet, PS = window.tfPinSpread, out = [], wait = (ms) => new Promise((r) => setTimeout(r, ms));
  if (!PS.nameAt) return ["pin-spread.js nameAt is missing"];
  const lay = L.layerGroup().addTo(map), dot = (ll, title) => { const m = window.tfPinDot(ll, { icon: "snow", c: "#1c7ed6", title }); m.on("click", () => {}); lay.addLayer(m); return m; };
  map.setView([36.70, 137.84], 12, { animate: false });
  const at = map.containerPointToLatLng([60, 500]);
  const st = dot(at, "Station"); st.bindTooltip("21 cm", { permanent: true, direction: "top" });
  dot(at, "Beside 1"); dot(at, "Beside 2");
  await wait(600);
  if (!PS.hidden(st)) out.push("three pins on one spot were not grouped");
  if (st.isTooltipOpen()) out.push("a pin's label stays on the map over the count pin the pin went into");
  await wait(2500);
  const rs = ((window.tfJpResorts && window.tfJpResorts.list()) || []).filter((r) => map.getBounds().contains([r.lat, r.lon]));
  for (const r of rs) dot([r.lat, r.lon], `On ${r.name}`);
  await wait(900);
  if (!PS.boxes()) out.push("the pins were never laid out for the view at Hakuba");
  const names = [...document.querySelectorAll("#map .jr-pin:not(.jr-crowd)")].map((e) => ({ n: e.textContent, r: e.getBoundingClientRect() })).filter((q) => q.r.width);
  if (rs.length >= 5 && names.length < rs.length / 2) out.push(`only ${names.length} of ${rs.length} resort names show at Hakuba`);
  const box = map.getContainer().getBoundingClientRect();
  for (const q of names) for (const k of PS.boxes() || []) {
    const x = Math.min(q.r.right, box.left + k.x + k.w / 2) - Math.max(q.r.left, box.left + k.x - k.w / 2), y = Math.min(q.r.bottom, box.top + k.y + k.h / 2) - Math.max(q.r.top, box.top + k.y - k.h / 2);
    if (x > 1 && y > 1) { out.push(`the name "${q.n}" covers a pin at Hakuba`); break; }
  }
  lay.remove();
  return out;
}
