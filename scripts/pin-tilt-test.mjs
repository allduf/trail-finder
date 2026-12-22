// Pins and names on native 3D's tilted, turned map (alex 2026-12-18, iPhone native 3D at Niseko, screen recording: count
// pins "5" and "3" on top of each other and on a red pin, "Niseko Moiwa Ski Resort" on top of a pin; Japan report R5, R6).
// The page laid the pins out on the flat map, seen from straight above and not turned, with 1.45x room: the tilted map
// brings the far ground much closer together than that, and shows ground past the flat map's edges, never laid out at all.
// Run by phone-test.mjs (pinTiltCheck) with the app's stand-in: a crowd of stand-in pins and names round Niseko, the native
// map "moved" to a few cameras, and what the page sends to native 3D put on that camera's screen here, with a projection
// of its own (tfNativeCam and pin-spread.js's are what's tested). Fails when two pins, or a name and a pin, cover each other.

export const TILT_CAMS = [
  { zoom: 11, pitch: 60, bearing: 0 }, { zoom: 11, pitch: 60, bearing: 75 }, { zoom: 11.45, pitch: 72, bearing: 200 },
  { zoom: 12.4, pitch: 55, bearing: 310 }, { zoom: 10.6, pitch: 0, bearing: 0 }, { zoom: 11.4, pitch: 0, bearing: 140 },
];
const AT = { lat: 42.86, lon: 140.68 };

// In the page: the stand-in pins and names (two of each kind of pin: canvas and html), about 1 km apart and closer.
export function pinTiltAdd({ at }) {
  const L = window.L, map = window.tfLeaflet, lay = (window.__tilt = L.layerGroup().addTo(map));
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 90; i++) {
    const ll = [at.lat + (rnd() - 0.5) * 0.5, at.lon + (rnd() - 0.5) * 0.6], title = `Tilt ${i}`;
    const m = i % 2 ? window.tfPinDot(ll, { icon: "sled", c: "#c2255c", title }) : L.marker(ll, { icon: L.divIcon({ className: "", html: window.tfPin("camera", { cls: "wc-pin bc" }), iconSize: [30, 30], iconAnchor: [15, 15] }), title });
    m.on("click", () => {}); lay.addLayer(m);
    if (i % 6) continue;
    // A name a little way off the pin, as a resort's by its webcam.
    const n = L.marker([ll[0] + 0.004, ll[1]], { icon: L.divIcon({ className: "", html: `<span class="jr-pin" style="display:inline-flex;font:700 11px/1.25 system-ui;padding:2px 8px;white-space:nowrap;background:#1d2b3a;color:#fff">Tilt Ski Resort ${i}</span>`, iconSize: [0, 0], iconAnchor: [0, 0] }), title: `Tilt Ski Resort ${i}`, n: i });
    n.on("click", () => {}); lay.addLayer(n);
  }
}

// In the page: the native map moved to this camera; what it was last sent, on its screen. Returns the problems.
export async function pinTiltProbe({ cam, at }) {
  const tm = window.__tm, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  tm.fire("moved", { lat: at.lat, lon: at.lon, zoom: cam.zoom, pitch: cam.pitch, bearing: cam.bearing, hand: true });
  await wait(1500);
  let data = null;
  for (const o of [...tm.opens, ...(tm.layers || [])]) { const d = o.key === "pins" ? o.data : o.pins || (o.layers && o.layers.pins); if (d) data = d; }
  if (!data) return { err: "no pins were sent to native 3D" };
  // MapLibre's camera over flat ground: a 36.87 degree field of view, 512 px tiles.
  const R = Math.PI / 180, W = innerWidth, H = innerHeight, far = H / 2 / Math.tan(18.435 * R), world = 512 * 2 ** cam.zoom;
  const merc = (lat, lon) => [((lon + 180) / 360) * world, ((1 - Math.asinh(Math.tan(lat * R)) / Math.PI) / 2) * world];
  const c = merc(at.lat, at.lon), b = cam.bearing * R, p = cam.pitch * R, pins = [], names = [];
  for (const f of JSON.parse(data).features) {
    const q = merc(f.geometry.coordinates[1], f.geometry.coordinates[0]), dx = q[0] - c[0], dy = q[1] - c[1];
    const right = dx * Math.cos(b) + dy * Math.sin(b), ahead = dx * Math.sin(b) - dy * Math.cos(b), deep = far + ahead * Math.sin(p);
    if (deep <= 0) continue;
    const x = W / 2 + (right * far) / deep, y = H / 2 - (ahead * Math.cos(p) * far) / deep;
    if (x < 0 || x > W || y < 0 || y > H) continue;
    const k = 0.5 + (0.5 * far) / deep, n = f.properties.n || "", name = /^Tilt Ski Resort/.test(n), side = f.properties.gb ? 34 : 28;
    (name ? names : pins).push({ n, x, y, w: (name ? 100 : side) * k, h: (name ? 18 : side) * k });
  }
  const hit = (a, z) => Math.abs(a.x - z.x) < (a.w + z.w) / 2 - 1 && Math.abs(a.y - z.y) < (a.h + z.h) / 2 - 1;
  const out = { pins: pins.length, names: names.length, bad: [] };
  pins.forEach((a, i) => { for (const z of pins.slice(i + 1)) if (hit(a, z)) out.bad.push(`"${a.n}" on "${z.n}"`); });
  names.forEach((a, i) => { for (const z of pins.concat(names.slice(i + 1))) if (hit(a, z)) out.bad.push(`the name "${a.n}" on "${z.n}"`); });
  return out;
}

// All the cameras, on a page with native 3D open: the problems in plain words.
export async function pinTiltProblems(page) {
  const problems = [];
  await page.evaluate(pinTiltAdd, { at: AT });
  for (const cam of TILT_CAMS) {
    const r = await page.evaluate(pinTiltProbe, { cam, at: AT }), what = `zoom ${cam.zoom}, tilted ${cam.pitch}, turned ${cam.bearing}`;
    if (r.err) { problems.push(`${what}: ${r.err}`); continue; }
    if (r.pins < 4) problems.push(`${what}: only ${r.pins} pins on the screen, nothing to check`);
    if (r.bad.length) problems.push(`${what}: ${r.bad.length} on top of each other (${r.bad.slice(0, 2).join(", ")})`);
  }
  await page.evaluate(() => { window.__tilt.remove(); });
  return problems;
}
