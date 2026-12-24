// Ground layers in the iPhone's own 3D map (native 3D, step 6; alex 2026-11-20: "every web feature working exactly the
// same on phone, in native 3D"): elevation lines, sun and shade, slope angle, slope direction, flats, elevation bands,
// new snow and the snow forecast (Skiing), and Hunting's slope layers.
// The page already paints these pictures, tile by tile, for its own 3D map (winter.js, contours.js, shade.js,
// hunting.js each list theirs in window.tfGround). The native 3D map (NativeGround.swift) asks this page for the same
// pictures as PNGs, so the colours, the forecasts and the estimates are the web's exactly, from one piece of code.
// The painting runs in the page (its own process), never on the native map's drawing thread.
//   - "ground" (window.tfNative.addLayer): which layers are on, with their zooms, versions and credits, and the colour
//     keys shown on the map. Sent at opening, and again when a layer goes on or off or is drawn again ("tf:ground").
//   - "groundTile" { r, id, z, x, y, s } from the native map: the picture comes back as "T|r|<base64 PNG>" ("" = nothing
//     there, "!" = it couldn't be painted now); "groundStop" { r } when the map no longer needs it.
// Avalanche (step 8) comes through here too, winter.js's own paint(), only to app builds that show its card beside it
// (native-avalanche.js): the PNGs are lossless, so the colours are Avalanche Canada's band ratings exactly.
// On the website, and in app builds without native 3D, this file does nothing.
(() => {
  "use strict";
  const C = window.Capacitor, N = window.tfNative;
  if (!C || !C.isNativePlatform || !C.isNativePlatform() || !N || !N.addLayer || !N.on || !N.post) return;
  const reg = () => window.tfGround || {};
  const isOn = (g) => { try { return !!g.on(); } catch { return false; } };
  const tr = (s) => (s && window.tfLang && window.tfLang.t ? window.tfLang.t(s) : s);

  // The colour keys: the same bars the page shows on its map (Skiing's, translated there) when the page's own are hidden
  // behind the native map, plus a layer's own.
  function keys() {
    const out = [];
    // Under the page (the one map), the page's own bars already show over the native map: not sent twice.
    const pageShows = N.pageKeys ? N.pageKeys() : false;
    if (!pageShows) for (const b of document.querySelectorAll("#skBars .sk-bar")) {
      const c = [...b.querySelectorAll(".bc i")].map((i) => i.style.backgroundColor || i.style.background);
      if (!c.length || c.some((x) => !/^(#|rgb)/.test(x))) continue;   // only plain colours (never the avalanche bar)
      out.push({ t: [...b.querySelectorAll(".bt")].map((e) => e.textContent.trim()).join(" · "), c, l: [...b.querySelectorAll(".bl span")].map((s) => s.textContent.trim()) });
    }
    // A layer's key title in the app's language: native 3D showed "Rider heatmap" in French (MTB bug hunt E7, 2026-12-18).
    for (const g of Object.values(reg())) if (g.key && isOn(g)) { try { const k = g.key(); if (k) out.push(k.t ? { ...k, t: tr(k.t) } : k); } catch {} }
    return out;
  }
  // A new version makes the native map drop that layer's pictures and paint them all again. The snow forecast and new
  // snow get a new version every few seconds while their points come in after a move (Open-Meteo, a few hundred a
  // minute), so in a tilted view the repaint never caught up and the layer slid away to the horizon and was gone (alex's
  // recording 2026-12-18, Niseko, 2-day snow forecast). Those layers now take a new version at most every VER_HOLD ms;
  // new pictures meanwhile are painted from the newest numbers all the same. Every other layer (avalanche, its bands,
  // sun and shade's moment) goes at once, as does a layer just turned on.
  const VER_HOLD = 20000, held = new Map();   // id -> [version sent, when]
  let holdT = 0;
  const HOLD_IDS = /^ski(fresh|snowfc\d?)$/;   // only the snow layers, whose numbers stream in (never shade, bands, avalanche)
  function verOf(id, g, v) {
    if (!HOLD_IDS.test(id) || g.keep) return v;
    const h = held.get(id), now = Date.now();
    if (!h || h[0] === v) { if (!h) held.set(id, [v, now]); return v; }
    if (now - h[1] >= VER_HOLD) { held.set(id, [v, now]); return v; }
    if (!holdT) holdT = setTimeout(() => { holdT = 0; window.dispatchEvent(new Event("tf:ground")); }, h[1] + VER_HOLD - now + 50);
    return h[0];
  }
  // A photo layer over the map's own photos (Winter's close-ups, from zoom 15) goes to the native map with "min" 0.
  // In tilted 3D MapLibre takes bigger squares far away, but never bigger than a layer's first zoom, so all the ground
  // to the horizon was asked for in zoom 15 squares: tipped to 80° close up at Blackcomb a real iPhone held 9,306
  // pictures at 18 frames a second, then the app closed; with big squares far away it held 562 at 60 (2026-12-22, Real iPhone
  // runs 51164789930 and 51176938457; alex the same day: "Did not crash but it is really slow"). The big squares are
  // answered empty at once (groundTile below): the photos under them show there. The layer is sent only from 2 zooms
  // before it shows, so a map further out asks for none of them. Painted layers (avalanche, slopes) have
  // nothing under them, so they keep their own first zoom and still reach the horizon. Elevation lines ("far": the first
  // zoom they paint simpler lines for far ground at) go with "min" 0 too: with the map tipped over, squares of their own
  // first zoom to the horizon took 418 to 609 MB on a real iPhone (2026-12-24, Real iPhone run 51543219440).
  const near = new Set();
  let zoom = null;   // the native map's own zoom, from its last move; at opening the page's (one more than MapLibre's)
  const zoomNow = () => { if (zoom != null) return zoom; try { return window.tfLeaflet.getZoom() - 1; } catch { return 99; } };
  function isNear(id, g) {
    if (!g.photo && !g.far) return true;
    // Photos: 2 zooms before they show. Lines: just as their first zoom shows (far squares would show sooner), half a zoom to spare going out.
    const z = zoomNow(), first = g.min - (g.photo ? 2 : 1.5), yes = z >= first || (near.has(id) && z > first - (g.photo ? 1 : 0.5));
    if (yes) near.add(id); else near.delete(id);
    return yes;
  }
  // A layer with "big" goes to builds that can (TrailMap.features has "groundBig") in squares of 512 px, each the same four
  // pictures side by side, one zoom further out (pictures that draw as images only, never painted pixels): the same look from a quarter of the requests and draws.
  const isBig = (g) => !!g.big && !g.photo && !!N.has && N.has("groundBig");
  async function paintBig(g, z, x, y, signal) {
    const four = await Promise.all([0, 1, 2, 3].map((i) => g.paint(z + 1, 2 * x + (i & 1), 2 * y + (i >> 1), signal)));
    const one = four.find(Boolean);
    if (!one) return null;
    const w = one.width, cv = new OffscreenCanvas(2 * w, 2 * w), cx = cv.getContext("2d");
    four.forEach((im, i) => { if (!im) return; cx.drawImage(im, (i & 1) * w, (i >> 1) * w); if (im.close) im.close(); });
    return cv;
  }
  function state() {
    const layers = [];
    for (const [id, g] of Object.entries(reg())) {
      if (!isOn(g)) { held.delete(id); near.delete(id); continue; }
      if (!isNear(id, g)) continue;
      let v = "0"; try { v = String(g.ver ? g.ver() : 0); } catch {}
      const big = isBig(g), less = big ? 1 : 0;
      layers.push({ id, v: verOf(id, g, v.replace(/[^\w.-]/g, "")), min: g.photo || g.far ? 0 : (g.min || 0) - less, max: (g.max || 14) - less, ...(big && { size: 512 }), op: g.opacity || 1, z: g.z || 0, credit: tr(g.credit || ""), keep: !!g.keep });
    }
    return JSON.stringify({ layers, keys: keys() });
  }
  // sent: what the native map got last, by an open (its layers are read then) or by a change sent below. Kept only from
  // the change sends, an open that got a different state was missed: a layer turned on after it then matched an older
  // send and never went (Hiking's slope angle stayed off native 3D now and then, phone test 2026-11-26).
  let last = 0, timer = 0, sent = "";
  N.addLayer("ground", () => (sent = state()));
  // Changes while the native map is open (new snow numbers, more forecast points in): at most every 4 s, as the web 3D
  // map does, since each one loads that layer's tiles again.
  // Up to 4 s after the change: the map may have closed meanwhile, and N.send then sends nothing, so nothing is marked as
  // sent (its next open reads the layers itself).
  const sendNow = () => { timer = 0; last = Date.now(); if (!N.isOpen()) return; const s = state(); if (s !== sent) { sent = s; N.send("ground"); } };
  // The sun and shade time slider (shade.js, detail.fast) moves the moment as the finger slides: once a second then.
  // A layer turned on or off (Layers, a sport picked): at once. It waited up to 4 s behind the last change sent (alex
  // 2026-12-07: "Test when you change the keys too", "It too too long too"). Read a moment after the event: some layers
  // tell before they turn.
  let timerAt = 0, probe = 0, fast = false;
  const ids = (s) => { try { return JSON.parse(s).layers.map((l) => l.id).join(); } catch { return ""; } };
  const avyV = (s) => { try { const l = JSON.parse(s).layers.find((x) => x.id === "avy"); return l ? l.v : ""; } catch { return ""; } };
  window.addEventListener("tf:ground", (e) => {
    if (!N.isOpen()) return;
    fast = fast || !!(e && e.detail && e.detail.fast);
    if (probe) return;
    probe = setTimeout(() => {
      probe = 0;
      // A new avalanche picture (a new day, bulletin or problem list): at once too, so the stripes never lag the card that
      // native-avalanche.js sends with it (2026-12-11 audit, N4).
      const now = state(), at = ids(now) !== ids(sent) || avyV(now) !== avyV(sent) ? Date.now() : last + (fast ? 1000 : 4000);
      fast = false;
      if (timer && timerAt <= at) return;
      clearTimeout(timer);
      timerAt = at;
      timer = setTimeout(sendNow, Math.max(0, at - Date.now()));
    }, 30);
  });

  // A picture as PNG bytes in base64 ("" for an empty one). Painted pixels (ImageData) are written to the PNG as they
  // are, byte for byte: a canvas would round see-through colours by one or two (premultiplied alpha), and the slope
  // colours must stay exactly the web's.
  const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  function chunk(type, data) {
    const out = new Uint8Array(12 + data.length), v = new DataView(out.buffer);
    v.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    v.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)));
    return out;
  }
  async function pngOf(img) {
    const w = img.width, h = img.height, raw = new Uint8Array((w * 4 + 1) * h);
    for (let y = 0; y < h; y++) raw.set(img.data.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);   // filter 0 per row
    const z = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
    const head = new Uint8Array(13), v = new DataView(head.buffer);
    v.setUint32(0, w); v.setUint32(4, h); head[8] = 8; head[9] = 6;   // 8 bits, RGBA
    const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", z), chunk("IEND", new Uint8Array(0))];
    const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
    parts.reduce((at, p) => (out.set(p, at), at + p.length), 0);
    return out;
  }
  const b64 = (b) => { let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
  // photo: a photo layer (the Winter close-ups): sent as JPEG when it has no see-through part. A lossless PNG of a photo
  // is about 195 KB of text per picture through the app's bridge (57 MB for one tilted view at Whistler), a JPEG about
  // a fifth of that; MapLibre on iPhone and Android reads the picture's own bytes, whatever the address says (.png).
  async function png(img, photo = false) {
    if (!img) return "";
    if (img instanceof ImageData) {
      let any = false;
      for (let i = 3; i < img.data.length; i += 4) if (img.data[i]) { any = true; break; }
      if (!any) return "";
      if (!photo && typeof CompressionStream !== "undefined") return b64(await pngOf(img));
    }
    const w = img.width || 256, h = img.height || 256;
    // A photo on a page canvas: Safari's OffscreenCanvas gave a PNG when asked for a JPEG (the phone test, on WebKit).
    const cv = !photo && typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
    const cx = cv.getContext("2d", photo ? { willReadFrequently: true } : undefined);
    if (img instanceof ImageData) cx.putImageData(img, 0, 0);
    else { cx.drawImage(img, 0, 0); if (img.close) img.close(); }
    let type = "image/png";
    if (photo) {
      const a = cx.getImageData(0, 0, w, h).data;
      let solid = true;
      for (let i = 3; i < a.length; i += 4) if (a[i] < 255) { solid = false; break; }
      if (solid) type = "image/jpeg";
    }
    const q = type === "image/jpeg" ? 0.9 : undefined;
    const blob = cv.convertToBlob ? await cv.convertToBlob({ type, quality: q }) : await new Promise((ok) => cv.toBlob(ok, type, q));
    if (!blob) return "";
    return b64(new Uint8Array(await blob.arrayBuffer()));
  }
  // A few pictures painted at once, the newest asked first (the view now); the rest wait in line, and one the map no
  // longer needs ("groundStop") leaves the line unpainted. Before, every picture asked for started at once: a tilted
  // view, a zoom out and back, or the map asking again for everything after the page reloaded, had hundreds painting
  // together in the page, with their photos, canvases and PNGs all held at the same time (a tester's iPhone 15 Pro, page
  // restarts in Skiing at Whistler, 3 in 3 minutes, 2026-12-01). Photos (they download) have their own line, so the
  // painted layers (avalanche, slopes, lines) never wait behind them.
  const lines = { paint: { slots: 4, busy: 0, line: [] }, photo: { slots: 4, busy: 0, line: [] } };
  const jobs = new Map();
  async function paintOne(e, g, ac) {
    let data = "";
    try { if (g && isOn(g)) data = await png(await (e.s === 512 ? paintBig(g, +e.z, +e.x, +e.y, ac.signal) : g.paint(+e.z, +e.x, +e.y, ac.signal)), !!g.photo); } catch { data = "!"; }   // failed (no signal...): asked again later
    jobs.delete(e.r);
    if (!ac.signal.aborted) N.post("ground", `T|${e.r}|${data}`);
  }
  function pump(q) {
    while (q.busy < q.slots && q.line.length) {
      const [e, g] = q.line.pop(), ac = jobs.get(e.r);
      if (!ac || ac.signal.aborted) continue;   // stopped while it waited
      q.busy++;
      paintOne(e, g, ac).finally(() => { q.busy--; pump(q); });
    }
  }
  N.on("groundTile", (e) => {
    if (jobs.has(e.r)) return;   // asked twice: once is enough
    const g = reg()[e.id];
    if (g && (g.photo ? +e.z < (g.min || 0) : g.far && +e.z + (e.s === 512 ? 1 : 0) < g.far)) { N.post("ground", `T|${e.r}|`); return; }   // a big square far away (isNear above)
    const q = g && g.photo ? lines.photo : lines.paint;
    jobs.set(e.r, new AbortController());
    q.line.push([e, g]);
    if (q.line.length > 100) q.line = q.line.filter(([o]) => jobs.has(o.r));   // the stopped ones out
    pump(q);
  });
  N.on("groundStop", (e) => { const j = jobs.get(e.r); if (j) { jobs.delete(e.r); j.abort(); } });
  // Zoomed near enough for a close-up layer, or away from it: sent as the move ends.
  N.on("moved", (e) => {
    if (!isFinite(e.zoom)) return;
    zoom = +e.zoom;
    if (N.isOpen() && ids(state()) !== ids(sent)) { clearTimeout(timer); sendNow(); }
  });
  N.on("closed", () => { zoom = null; near.clear(); });
  // The first time a native 3D map with ground layers opens on this phone, its layers stop sending to the web 3D map.
  N.on("groundReady", () => { try { localStorage.setItem("tf-native-ground", "1"); } catch {} });
})();
