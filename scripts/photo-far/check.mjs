// The zoomed-out satellite photo, and the provinces' photo servers. Called by scripts/phone-test.mjs with its own helpers:
// photoFarCheck({ phone, step, SITE, SPORTS, root }). Each step below fails before its fix:
//  - Esri's photo at zoom 11 and below is a much darker one than from zoom 12: forest was almost black, so the far hills in
//    3D turned black behind the near ones (alex 2026-12-22, Fishing 3D at Squamish). Checked with made-up pictures in the
//    real photos' colours: forest at zoom 10 must come out close to forest at zoom 13, in every sport; the sea and snow,
//    which already match, must stay as they were. The 3D map's photos go through the same lift.
//  - The iPhone and Android apps must use the same numbers as the website, once they have the lift (EsriFar).
//  - Ontario's photo server took 6 s to over 25 s to answer (2026-12-22) and every square waited for it: now 3 s at
//    most, then Esri's photo, and after three late answers it's left alone for a minute.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// Average colours of the real photos (110 places across Canada; the sea off Haida Gwaii; snow).
const FAR = { forest: [25, 45, 10], sea: [10, 28, 42], snow: [225, 230, 238] }, NEAR = [48, 68, 42];

export async function photoFarCheck({ phone, step, SITE, SPORTS, root }) {
  const p = await phone(), { page } = p;
  const GROUND = { 9: "sea", 7: "snow" };   // by zoom (the page keeps the pictures it has); the others are forest
  const made = new Map();   // colour -> JPEG
  const jpeg = async (c) => {
    if (!made.has(c.join())) made.set(c.join(), Buffer.from(await page.evaluate((c) => {
      const cv = document.createElement("canvas"); cv.width = cv.height = 256;
      const cx = cv.getContext("2d"); cx.fillStyle = `rgb(${c})`; cx.fillRect(0, 0, 256, 256);
      return cv.toDataURL("image/jpeg", 0.95).split(",")[1];
    }, c), "base64"));
    return made.get(c.join());
  };
  const cors = { "access-control-allow-origin": "*" };
  await page.route(/ibasemaps-api\.arcgis\.com\/.*\/tile\//, async (r) => {
    const z = +r.request().url().match(/\/tile\/(\d+)\//)[1];
    return r.fulfill({ contentType: "image/jpeg", headers: cors, body: await jpeg(z <= 11 ? FAR[GROUND[z] || "forest"] : NEAR) }).catch(() => {});
  });
  // Every photo exists down to zoom 19, none at 20 (so the provinces' photos are asked for).
  await page.route(/ibasemaps-api\.arcgis\.com\/.*\/tilemap\//, (r) => {
    const [, z, top, left] = r.request().url().match(/\/tilemap\/(\d+)\/(\d+)\/(\d+)\//).map(Number);
    return r.fulfill({ contentType: "application/json", headers: cors, body: JSON.stringify({ valid: true, location: { left, top, width: 32, height: 32 }, data: Array(1024).fill(z <= 19 ? 1 : 0) }) }).catch(() => {});
  });
  let asked = 0;
  await page.route(/ws\.geoservices\.lrc\.gov\.on\.ca/, () => { asked++; });   // never answers
  let big = Buffer.alloc(5000, 1);
  let wait = 1200, qcAsked = 0, qcSent = 0;
  let since = 0, log = [];   // when each square of the map was asked for and answered, for the message if one is missing
  const note = (r, what) => { if (since) log.push(`${((Date.now() - since) / 1000).toFixed(1)}s ${r.request().url().match(/(\d+\/\d+)\.jpg/)[1]} ${what}`); };
  // New Brunswick's, made to be a server that breaks: half its squares get "too busy" at once, the others no answer.
  let nb = 0;
  await page.route(/geonb\.snb\.ca/, (r) => {
    const k = nb++ % 6;   // (some of its errors can't be read by a page, some come as a good answer holding a text)
    if (k < 3) return r.fulfill([{ status: 503, body: "" }, { status: 503, headers: cors, body: "" }, { contentType: "image/jpeg", headers: cors, body: '{"error":{"code":500}}' }][k]).catch(() => {});
  });
  await page.route(/servicesmatriciels\.mern\.gouv\.qc\.ca/, async (r) => {
    qcAsked++; note(r, "asked");
    await new Promise((ok) => setTimeout(ok, wait));
    return r.fulfill({ contentType: "image/jpeg", headers: cors, body: big }).then(() => { qcSent++; note(r, "sent"); }, () => note(r, "gone"));
  });
  try {
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForFunction(() => window.tfLeaflet && document.getElementById("basemap"), null, { timeout: 30_000 });
    // The middle of the photos on screen, as drawn.
    const seen = async (sport, z) => {
      await page.evaluate(({ sport, z }) => {
        const s = document.getElementById("sport"), b = document.getElementById("basemap");
        if (s.value !== sport) { s.value = sport; s.dispatchEvent(new Event("change")); }
        window.tfLeaflet.setView([49.75, -123.1], z, { animate: false });
        b.value = "sat"; b.dispatchEvent(new Event("change"));
      }, { sport, z });
      const read = () => page.evaluate(async (far) => {
        const out = [];
        for (const box of document.querySelectorAll(".leaflet-tile-loaded")) {
          const pic = [...box.querySelectorAll("canvas, img")].find((e) => e.style.display !== "none" && (e.tagName === "CANVAS" || (/World_Imagery/.test(e.src) && e.naturalWidth)));
          if (!pic || (pic.tagName === "IMG" && +(pic.src.match(/\/tile\/(\d+)\//) || [])[1] <= 11 !== far)) continue;
          const cv = document.createElement("canvas"); cv.width = cv.height = 1;
          const cx = cv.getContext("2d");
          let from = pic;
          if (pic.tagName === "IMG" && !pic.crossOrigin) { from = new Image(); from.crossOrigin = "anonymous"; from.src = pic.src + "&read"; await from.decode(); }   // a copy whose pixels can be read
          cx.drawImage(from, 100, 100, 1, 1, 0, 0, 1, 1);
          out.push([...cx.getImageData(0, 0, 1, 1).data].slice(0, 3));
          break;
        }
        return out;
      }, z <= 11);
      for (let i = 0; i < 40; i++) {
        // (the app may still move the map itself just after it opens: back to the zoom this check needs)
        // (Skiing opens its 3D map by itself, over the flat one read here: back to the flat map)
        await page.evaluate(() => { const b = document.getElementById("btn3d"); if (b && b.getAttribute("aria-pressed") === "true") b.click(); });
        const there = await page.evaluate((z) => window.tfLeaflet.getZoom() === z || (window.tfLeaflet.setView([49.75, -123.1], z, { animate: false }), false), z);
        const r = there ? await read() : []; if (r.length) return r[0]; await new Promise((ok) => setTimeout(ok, 250));
      }
      throw new Error(`no satellite photo on screen at zoom ${z}`);
    };
    const gap = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
    for (const sport of SPORTS) {
      await step(p, sport, "Satellite zoomed out is as bright as close up", async () => {
        const c = await seen(sport, 10);
        if (gap(c, NEAR) > 12) throw new Error(`forest zoomed out is rgb(${c}), close up rgb(${NEAR})`);
      }, 300);
    }
    await step(p, SPORTS[0], "Satellite zoomed out: water and snow keep their colours", async () => {
      for (const [k, z] of [["sea", 9], ["snow", 7]]) {
        await page.evaluate(() => { const b = document.getElementById("basemap"); b.value = "osm"; b.dispatchEvent(new Event("change")); });
        await page.waitForFunction(() => ![...document.querySelectorAll(".leaflet-tile img")].some((i) => /World_Imagery/.test(i.src)), null, { timeout: 10_000 });
        const c = await seen(SPORTS[0], z);
        if (gap(c, FAR[k]) > 8) throw new Error(`${k} is rgb(${c}), it was rgb(${FAR[k]})`);
      }
    }, 300);
    // 20 squares at once in southern Ontario, on a server that never answers; then 20 in Quebec, on a working one that
    // takes 1.2 s a square: those must all come (they wait their turn, six at a time: that isn't the server being slow).
    await step(p, "app", "A slow province photo server never holds the satellite map back, a busy one is waited for", async () => {
      const ask = (x, y, n = 20) => page.evaluate(async ([x, y, n]) => {
        const t0 = performance.now(), got = await Promise.all(Array.from({ length: n }, (_, i) => Promise.race([
          window.tfLocalPhoto(16, x + i, y), new Promise((ok) => setTimeout(() => ok(null), 12000))])));
        return { ms: Math.round(performance.now() - t0), n: got.filter(Boolean).length };
      }, [x, y, n]);
      const on = await ask(18100, 23900), again = await ask(18130, 23900), qc = await ask(19200, 23150);
      wait = 4000;   // the same server, now slow but answering: 30 squares would take 20 s in line
      const line = await ask(19230, 23150, 30);
      if (!asked) throw new Error("Ontario's server was never asked: this check tests nothing");
      if (on.ms > 6000) throw new Error(`Ontario's squares waited ${on.ms} ms`);
      if (again.ms > 1500) throw new Error(`the next Ontario squares still waited ${again.ms} ms`);
      // The same on the map itself: every square gets its sharp photo in the end, also the ones Esri's stood in for.
      // First let the made-up server finish with the squares just given up on: Safari's engine may keep their connections
      // until then, and the map's squares would wait behind them (a real server's are dropped at once).
      await new Promise((ok) => setTimeout(ok, 4500));
      qcAsked = qcSent = 0; since = Date.now();
      wait = 4000;   // (12 squares, six at a time: the last ones come after their 8 s)
      big = Buffer.from(await page.evaluate(() => {
        const cv = document.createElement("canvas"); cv.width = cv.height = 256;
        const cx = cv.getContext("2d"), px = cx.createImageData(256, 256);
        for (let i = 0; i < px.data.length; i++) px.data[i] = i % 4 === 3 ? 255 : (i * 7919) % 251;
        cx.putImageData(px, 0, 0);
        return cv.toDataURL("image/jpeg", 0.9).split(",")[1];
      }), "base64");
      const shown = () => page.evaluate(() => {
        const all = [...document.querySelectorAll(".leaflet-tile-loaded")].filter((b) => b.querySelector("img"));
        return { all: all.length, sharp: all.filter((b) => /^blob:/.test(b.lastElementChild.src || "")).length };
      });
      await page.evaluate(() => { window.tfLeaflet.setView([46.6, -73.2], 16, { animate: false }); const b = document.getElementById("basemap"); b.value = "sat"; b.dispatchEvent(new Event("change")); });
      let had = { all: 0, sharp: 0 };
      for (let i = 0; i < 80 && !(had.all >= 8 && had.sharp === had.all); i++) { await new Promise((ok) => setTimeout(ok, 500)); had = await shown(); }
      if (!(had.all >= 8 && had.sharp === had.all)) console.log("DETAIL", big.length, JSON.stringify(await page.evaluate(async () => {
        const b = await window.tfLocalPhoto(16, 19300, 23150).catch((e) => String(e)), out = { ask: b && (b.byteLength || b) };
        if (b && b.byteLength) { const i = new Image(); i.src = URL.createObjectURL(new Blob([b], { type: "image/jpeg" })); out.decode = await i.decode().then(() => i.naturalWidth, (e) => String(e)); }
        out.boxes = [...document.querySelectorAll(".leaflet-tile-loaded")].filter((x) => x.querySelector("img")).map((x) => [...x.children].map((k) => k.tagName + " " + (k.src || "").slice(0, 90) + " " + k.naturalWidth));
        return out;
      })), log.join(", "));
      if (!(had.all >= 8 && had.sharp === had.all)) throw new Error(`only ${had.sharp} of ${had.all} squares got their sharp photo in the end (asked ${qcAsked}, sent ${qcSent}; before, on their own: ${qc.n} of 20, ${line.n} of 30; picture ${big.length} bytes; map at zoom ${await page.evaluate(() => window.tfLeaflet.getZoom())}; ${log.join(", ")})`);
      const bad = await ask(20753, 23600), rest = await ask(20785, 23600);
      if (!nb) throw new Error("New Brunswick's server was never asked: this check tests nothing");
      if (bad.ms > 6000 || rest.ms > 1500) throw new Error(`a server that answers "too busy" held the squares ${bad.ms} ms, then ${rest.ms} ms`);
      if (line.ms > 11000) throw new Error(`squares waited ${line.ms} ms in line for a slow server`);
      if (qc.n !== 20) throw new Error(`only ${qc.n} of 20 Quebec photos came from a working server`);
    }, 300);
    await step(p, "app", "Zoomed-out satellite: the same lift in 3D, on iPhone and Android", async () => {
      const read = (f) => readFile(join(root, f), "utf8").catch(() => "");
      const [web, m3, sw, jv] = await Promise.all(["index.html", "map3d.js", "ios-app/plugins/TrailMap/ios/Sources/TrailMap/EsriFar.swift",
        "android-app/plugins/TrailMap/android/src/main/java/com/allduf/trailmap/EsriFar.java"].map(read));
      // (spaces as they come: the test runs on the trimmed scripts)
      if (!/z\s*<=\s*11\s*&&\s*!asIs\)\s*return own\.then\(\(buf\)\s*=>\s*farBytes\(/.test(m3)) throw new Error("map3d.js: the 3D map's zoomed-out photos aren't lifted (photoBytes)");
      if (!/rawP\s*=\s*photoBytes\(z,\s*x,\s*y,\s*sig,\s*true\)/.test(m3)) throw new Error("map3d.js: Skiing's painted snow must read the photo as it comes: lifted trees turn white");
      const NUMS = ["14", "34", "30", "0.23", "37", "0.24", "36", "0.18"];
      for (const [n, s] of [["index.html", web], ["EsriFar.swift", sw], ["EsriFar.java", jv]]) {
        if (!s) continue;   // (the apps get theirs with their next build)
        const f = s.slice(s.search(/tfFarPixels\s*=\s*\(d\)|func lift|void lift/));
        const miss = NUMS.filter((v) => !new RegExp(`(^|[^\\d.])${v.replace(".", "\\.")}f?([^\\d.]|$)`).test(f.slice(0, 1600)));
        if (miss.length) throw new Error(`${n} doesn't use the shared numbers: ${miss.join(", ")}`);
      }
      if (!!sw !== !!jv) throw new Error("only one of the two apps has the lift (EsriFar)");
    }, 100);
  } finally { await p.ctx.close(); }
}
