// A pin comes to native 3D with its real icon, not first as the app's plain square that then fades into it (alex's
// recording 2026-12-30 11:04 PM, Fishing to Hiking). Run by phone-test.mjs, about 1 s: Leaflet, line-icons.js and
// native-pins.js alone on an empty page, with the phone's map played by the test.
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

export async function pinPictureProblems(page, root) {
  const lf = (await readdir(join(root, "vendor"))).find((f) => /^leaflet-[\d.]+\.js$/.test(f));
  await page.evaluate(() => { document.body.innerHTML = '<div id="map" style="width:400px;height:600px"></div>'; });
  await page.addScriptTag({ content: await readFile(join(root, "vendor", lf), "utf8") });
  await page.evaluate(() => {
    window.tfLeaflet = L.map("map", { center: [50, -122], zoom: 12, zoomAnimation: false });
    const w = window.__p = { sent: [], open: true };
    let data = null;
    window.tfNative = { isOpen: () => w.open, has: () => true, skip() {}, addLayer: (key, fn) => { if (key === "pins") data = fn; }, send: (key) => { if (key === "pins") w.sent.push({ at: performance.now(), f: JSON.parse(data()).features }); } };
  });
  for (const f of ["line-icons.js", "native-pins.js"]) await page.addScriptTag({ content: await readFile(join(root, f), "utf8") });
  return page.evaluate(async () => {
    const bad = [], w = window.__p, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const icon = (name, c) => L.divIcon({ className: "", html: window.tfPin(name, { c }), iconSize: [30, 30] });
    const add = (n, name, c, lon) => L.marker([50, lon], { icon: icon(name, c), title: n }).on("click", () => {}).addTo(window.tfLeaflet);
    const has = (s, n) => s.f.find((f) => f.properties.n === n);
    // Every time a pin is sent, it's with a picture the phone has: in this send, or in one before.
    const plain = (n) => { const have = new Set(); let out = 0; for (const s of w.sent) { s.f.forEach((f) => { if (f.properties.pic) have.add(f.properties.pk); }); const p = has(s, n); if (p && !have.has(p.properties.pk)) out++; } return out; };
    const t0 = performance.now(), a = add("Hut one", "camera", "#a0522d", -122.03);
    add("View two", "camera", "#ff8c00", -121.97);
    const until = async (ok, ms = 5000) => { const e = performance.now() + ms; while (!ok() && performance.now() < e) await wait(50); };
    await until(() => ["Hut one", "View two"].every((n) => w.sent.some((s) => has(s, n))));
    await wait(300);
    for (const n of ["Hut one", "View two"]) {
      const first = w.sent.find((s) => has(s, n));
      if (!first) { bad.push(`"${n}" never came to the phone's map`); continue; }
      if (plain(n)) bad.push(`"${n}" came as a plain square first`);
      if (first.at - t0 > 2000) bad.push(`"${n}" came after ${Math.round(first.at - t0)} ms`);
    }
    // A pin already there that changes its look stays on the map with the look it had until the new one is ready.
    const from = w.sent.length, old = (has(w.sent[from - 1] || { f: [] }, "Hut one") || { properties: {} }).properties.pk;
    a.setIcon(icon("camera", "#123456")); window.dispatchEvent(new Event("tf:pins-spread"));
    await wait(1200);
    const after = w.sent.slice(from);
    if (after.some((s) => !has(s, "Hut one"))) bad.push("a pin that changed its look left the map meanwhile");
    if (plain("Hut one")) bad.push("a pin that changed its look showed as a plain square meanwhile");
    if (!after.length || has(after[after.length - 1], "Hut one")?.properties.pk === old) bad.push("a pin's new look never came");
    // Over 80 looks in view: every pin comes, and the sends stop once they're all there.
    const many = Array.from({ length: 90 }, (_, i) => add(`Many ${i}`, "camera", `#${(0x203040 + i * 517).toString(16)}`, -122.05 + i * 0.001));
    const all = () => { const s = w.sent[w.sent.length - 1]; return many.every((m) => { const f = has(s, m.options.title); return f && f.properties.pk; }); };
    await until(all);
    if (!all()) bad.push("with 90 looks in view, some pins never came with their pictures");
    await wait(300); const quiet = w.sent.length; await wait(500);
    if (w.sent.length > quiet) bad.push(`with 90 looks in view, the pins are sent again and again (${w.sent.length - quiet} times in 0.5 s)`);
    many.forEach((m) => m.remove());
    // A picture that can't be drawn: the pin still comes, as the app's own square.
    const real = window.Image; window.Image = function () { const i = new real(); Object.defineProperty(i, "src", { set() { setTimeout(() => i.onerror && i.onerror(), 10); } }); return i; };
    add("Lost three", "camera", "#00aa55", -122); await until(() => has(w.sent[w.sent.length - 1], "Lost three")); window.Image = real;
    if (!has(w.sent[w.sent.length - 1], "Lost three")) bad.push("a pin whose picture can't be drawn never came at all");
    return bad;
  });
}
