// The satellite photos' patches evened out (even-photo.js). Called by scripts/phone-test.mjs with its own helpers:
// photoEvenCheck({ phone, step, SITE, SPORTS, root }).
// What alex saw (2026-12-22, Fishing 3D at Squamish): a patchwork of different greens with straight edges, because Esri
// puts a town's own air photo beside satellite photos of other years. Checked with made-up photos: one half of the
// country olive, the other blue-green, meeting in the middle of the screen; the zoomed-out photo is one even green.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const LEFT = [112, 108, 62], RIGHT = [44, 74, 66], FAR = [25, 45, 10];

export async function photoEvenCheck({ phone, step, SITE, SPORTS, root }) {
  const p = await phone(), { page } = p, LAT = 49.75, LON = -123.1, EDGE = Math.floor(((LON + 180) / 360) * 4096);   // a zoom-12 square's left side
  const made = new Map(), cors = { "access-control-allow-origin": "*" };
  const jpeg = async (c) => {
    if (!made.has(c.join())) made.set(c.join(), Buffer.from(await page.evaluate((c) => {
      const cv = document.createElement("canvas"); cv.width = cv.height = 256;
      const cx = cv.getContext("2d"); cx.fillStyle = `rgb(${c})`; cx.fillRect(0, 0, 256, 256);
      return cv.toDataURL("image/jpeg", 0.95).split(",")[1];
    }, c), "base64"));
    return made.get(c.join());
  };
  await page.route(/ibasemaps-api\.arcgis\.com\/.*\/tile\//, async (r) => {
    const [, z, , x] = r.request().url().match(/\/tile\/(\d+)\/(\d+)\/(\d+)/).map(Number);
    return r.fulfill({ contentType: "image/jpeg", headers: cors, body: await jpeg(z <= 11 ? FAR : x / 2 ** (z - 12) < EDGE ? LEFT : RIGHT) }).catch(() => {});
  });
  await page.route(/ibasemaps-api\.arcgis\.com\/.*\/tilemap\//, (r) => {
    const [, , top, left] = r.request().url().match(/\/tilemap\/(\d+)\/(\d+)\/(\d+)\//).map(Number);
    return r.fulfill({ contentType: "application/json", headers: cors, body: JSON.stringify({ valid: true, location: { left, top, width: 32, height: 32 }, data: Array(1024).fill(1) }) }).catch(() => {});
  });
  const gap = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  try {
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForFunction(() => window.tfLeaflet && document.getElementById("basemap"), null, { timeout: 30_000 });
    for (const sport of SPORTS) {
      await step(p, sport, "Satellite: photos of two years side by side show one colour, not a patchwork", async () => {
        let got = null;
        for (let i = 0; i < 40; i++) {
          got = await page.evaluate(({ sport, lat, edge, first }) => {
            const s = document.getElementById("sport"), b = document.getElementById("basemap"), d3 = document.getElementById("btn3d");
            if (s.value !== sport) { s.value = sport; s.dispatchEvent(new Event("change")); }
            if (d3 && d3.getAttribute("aria-pressed") === "true") d3.click();   // (Skiing opens in 3D: the flat map is read here)
            const m = window.tfLeaflet, lon = (edge / 4096) * 360 - 180;
            if (first || m.getZoom() !== 13) m.setView([lat, lon], 13, { animate: false });
            if (first || b.value !== "sat") { b.value = "sat"; b.dispatchEvent(new Event("change")); }
            // The photo 60 points left and right of the edge, as drawn.
            const mid = document.getElementById("map").getBoundingClientRect(), at = (dx) => {
              const x = mid.left + m.latLngToContainerPoint([lat, lon]).x + dx, y = mid.top + mid.height / 2;
              for (const cv of document.querySelectorAll(".leaflet-tile-loaded canvas.tf-far")) {
                const r = cv.getBoundingClientRect();
                if (x < r.left || x >= r.right || y < r.top || y >= r.bottom) continue;
                const one = document.createElement("canvas"); one.width = one.height = 1;
                const cx = one.getContext("2d"), k = cv.width / r.width;
                cx.drawImage(cv, (x - r.left) * k, (y - r.top) * k, 1, 1, 0, 0, 1, 1);
                return [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3);
              }
              return null;
            };
            return [at(-60), at(60)];
          }, { sport, lat: LAT, edge: EDGE, first: !i });
          if (got[0] && got[1] && gap(...got) <= 25) return;
          await new Promise((ok) => setTimeout(ok, 250));
        }
        throw new Error(got[0] && got[1] ? `rgb(${got[0]}) beside rgb(${got[1]}): the two photos were rgb(${LEFT}) and rgb(${RIGHT})` : "no evened photo on screen at zoom 13");
      }, 300);
    }
    await step(p, "app", "Satellite's evened colours: no seam between squares, snow left alone, fast enough", async () => {
      const r = await page.evaluate(() => {
        const E = window.tfEven && window.tfEven.engine(); if (!E) return null;
        const { C, N } = E, M = C + 2, wide = 4 * C, val = (x, y, c) => 60 + 30 * Math.sin(x / 9 + c) + 25 * Math.cos(y / 14) + (x > 100 ? 40 : 0);
        const cut = (x0, f) => { const o = new Float32Array(N * N * 3); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let c = 0; c < 3; c++) o[(y * N + x) * 3 + c] = f(x + x0, y, c); return o; };
        const a = E.work(cut(0, val), cut(0, () => 70)), t = performance.now(), b = E.work(cut(C, val), cut(C, () => 70)), ms = performance.now() - t;
        let seam = 0;   // the last two columns of one square's grid are the first two of the next one's
        for (let y = 0; y < M; y++) for (let k = 0; k < 2; k++) for (let c = 0; c < 3; c++) seam = Math.max(seam, Math.abs(a[(y * M + C + k) * 3 + c] - b[(y * M + k) * 3 + c]));
        const s = E.work(cut(0, () => 230), cut(0, () => 90));
        return { seam, snow: Math.max(...s.map(Math.abs)), ms, wide };
      });
      if (!r) throw new Error("even-photo.js isn't there");
      if (r.seam > 1.5) throw new Error(`two squares side by side differ by ${r.seam.toFixed(1)} at their edge`);
      if (r.snow > 0.5) throw new Error(`snow changed by ${r.snow.toFixed(1)}`);
      if (r.ms > 400) throw new Error(`one square took ${Math.round(r.ms)} ms`);
      const m3 = await readFile(join(root, "map3d.js"), "utf8");
      if (/refreshTiles\(/.test(m3) || !/tile\.state\s*===\s*"loaded"\)\s*\{\s*again\.push/.test(m3)) throw new Error("map3d.js: a late colour change may only reload a photo that has its picture (evenLate)");
      if (!/tfsat[\s\S]{0,400}await photoPic\(/.test(m3)) throw new Error("map3d.js: the 3D map's photos aren't evened out");
      // The iPhone and Android do the same sums with the same numbers, once they have them.
      const read = (f) => readFile(join(root, f), "utf8").catch(() => "");
      const sw = await read("ios-app/plugins/TrailMap/ios/Sources/TrailMap/EsriEven.swift"), jv = await read("android-app/plugins/TrailMap/android/src/main/java/com/allduf/trailmap/EvenColours.java");
      if (!!sw !== !!jv) throw new Error("only one of the two apps evens out the photos");
      for (const [n, f, names] of [["the website", await read("even-photo.js"), ["NEAR", "BROAD", "REACH", "KEEP", "BIG"]], ["the iPhone", sw, ["near", "broad", "reach", "keep", "big"]], ["Android", jv, ["NEAR", "BROAD", "REACH", "KEEP", "BIG"]]]) {
        if (!f) continue;
        const off = names.filter((k, i) => !new RegExp(`\\b${k}(: Float)?\\s*=\\s*${["1\\.25", "6\\.25", "14", "0?\\.75", "4"][i]}(?![\\d.])`).test(f));
        if (off.length) throw new Error(`${n} doesn't use the shared numbers: ${off.join(", ")}`);
      }
      // Native 3D: a photo kept by an older app build never shows its old colours beside the new ones (an address of their
      // own), and a photo is never held back long for its colours, nor downloaded over and over for them.
      if (sw) {
        const I = "ios-app/plugins/TrailMap/ios/Sources/TrailMap/", A = "android-app/plugins/TrailMap/android/src/main/java/com/allduf/trailmap/", ej = await read(A + "EsriEven.java");
        if (!/EsriEven\.own\(/.test(await read(I + "TrailMapPlugin.swift")) || !/EsriEven\.own\(/.test(await read(A + "TrailMapScreen.java"))) throw new Error("native 3D: photos kept with their old colours can show beside the new ones (EsriEven.own)");
        if (!/even=1"/.test(await read(I + "NativeBaseStyles.swift")) || !/even=1"/.test(await read(A + "BaseStyles.java"))) throw new Error("native 3D: the keyless photo address has no even=1");
        if (/asyncAfter/.test(sw) || !/grid\.getNow\(null\)/.test(ej)) throw new Error("native 3D: a photo must never wait for its colours");
        if (!/EsriEven\.raw\(t\)/.test(await read(I + "EsriFar.swift")) || !/raws\.get\(key\)/.test(ej)) throw new Error("native 3D: a photo asked for again for its colours must come from memory, not be downloaded again");
        if (!/asked <= 14 \? "max-age=/.test(sw) || !/asked < 14 \? "max-age=/.test(ej)) throw new Error("native 3D: a photo shown as it came is asked for again for its colours, but not forever");
      }
    }, 100);
  } finally { await p.ctx.close(); }
}
