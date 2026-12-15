// Video maker, step 1: film a shot list on the live site, one still frame at a time (stop-motion, so nothing lags).
//   node tools/video/film.mjs tools/video/videos/<name>.json [out dir]
// Writes <out>/film/f/00000.jpg ... and <out>/film/film.json: the frames, where each line starts and ends, every tap
// (for the finger), every ring (what the voice names), all in CSS pixels of the phone screen.
// Shot list format: tools/video/README.md.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const SPEC = JSON.parse(readFileSync(process.argv[2], "utf8"));
const OUT = resolve(process.argv[3] || `out/video/${SPEC.name}`, "film");
const [VW, VH] = SPEC.size || [430, 932];
const DSF = +(process.env.DSF || SPEC.dsf || 3);   // 3 = sharp iPhone Pro Max frames (1290 x 2796)
const SITE = process.env.SITE || SPEC.site || "https://trailfinderapp.ca/";
rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT + "/f", { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
const LOG = { size: [VW, VH], dsf: DSF, frames: [], lines: [], taps: [], rings: [], problems: [] };
let p, line = null;
const save = () => writeFileSync(OUT + "/film.json", JSON.stringify(LOG, null, 1));
const ev = (f, a) => p.evaluate(f, a).catch((e) => ({ err: e.message }));
const problem = (msg) => { console.log("PROBLEM", msg); LOG.problems.push(`${line ? line.id + ": " : ""}${msg}`); save(); };

// One frame: wait until every map has drawn all its tiles, then take the picture.
async function snap() {
  await ev(() => {
    document.querySelectorAll("dialog.wnew[open]").forEach((d) => d.close());
    const ms = [];
    if (window.tfLeaflet) window.tfLeaflet.eachLayer((l) => { if (l.getMaplibreMap) ms.push(l.getMaplibreMap()); });
    return Promise.all(ms.map((m) => new Promise((r) => { const t = setTimeout(r, 5000); m.once("idle", () => { clearTimeout(t); r(); }); m.triggerRepaint(); })));
  });
  await sleep(250);
  const f = `${OUT}/f/${String(LOG.frames.length).padStart(5, "0")}.jpg`;
  await p.screenshot({ path: f, type: "jpeg", quality: 95 });
  LOG.frames.push(f); save();
}

// Find an element by CSS selector and, if given, a pattern its text must match.
const FIND = `(sel,text)=>[...document.querySelectorAll(sel)].find((x)=>x.getClientRects().length&&(!text||new RegExp(text,"i").test(x.innerText.trim())))`;
const rectOf = async (sel, text) => {
  const r = await ev(([sel, text, F]) => { const e = eval(F)(sel, text); if (!e) return null; e.scrollIntoView({ block: "nearest" }); const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; }, [sel, text, FIND]);
  return Array.isArray(r) ? r : null;
};
const pt = (ll) => ev((ll) => { const m = window.tfLeaflet, q = m.latLngToContainerPoint(ll), r = m.getContainer().getBoundingClientRect(); return [r.left + q.x, r.top + q.y]; }, ll);
function scroller(sel, text) {   // the scrolling box an element sits in, kept as window.__sc
  return ev(([sel, text, F]) => { let e = eval(F)(sel, text); if (!e) return null; let s = e.parentElement; while (s && !(s.scrollHeight > s.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(s).overflowY))) s = s.parentElement; if (!s) return "fits"; window.__sc = s; return [s.scrollTop, e.getBoundingClientRect().top - s.getBoundingClientRect().top]; }, [sel, text, FIND]);
}
async function smoothScroll(from, to, steps) {
  for (let i = 1; i <= steps; i++) { await ev((y) => (window.__sc.scrollTop = y), Math.round(from + (to - from) * ease(i / steps))); await sleep(120); await snap(); }
}

// Every action a line can do. Each returns nothing; frames are taken inside.
const ACT = {
  async view(a) { const [lat, lon, z] = a.view; await ev(([lat, lon, z]) => window.tfLeaflet.setView([lat, lon], z, { animate: false }), [lat, lon, z]); await sleep(a.settle || 6000); await snap(); },
  async fit(a) { await ev((b) => window.tfLeaflet.fitBounds(b, { paddingTopLeft: [30, 230], paddingBottomRight: [30, 170], animate: false }), a.fit); await sleep(a.settle || 6000); await snap(); },
  async sheet(a) { await ev((w) => window.tfSnapTo && window.tfSnapTo(w), a.sheet); await sleep(a.settle || 1800); await snap(); },
  async tap(a) {
    const r = await rectOf(a.tap, a.text);
    if (!r) return problem(`nothing to tap: ${a.tap} ${a.text || ""}`);
    await snap(); LOG.taps.push({ f: LOG.frames.length - 1, x: r[0] + r[2] / 2, y: r[1] + r[3] / 2 });
    await ev(([sel, text, F]) => eval(F)(sel, text).click(), [a.tap, a.text, FIND]);
    await sleep(a.settle || 2000); await snap();
  },
  async tapMap(a) {
    const q = await pt(a.tapMap); if (!Array.isArray(q)) return problem("map not ready for tapMap");
    await snap(); LOG.taps.push({ f: LOG.frames.length - 1, x: q[0], y: q[1] });
    await p.touchscreen.tap(q[0], q[1]); await sleep(a.settle || 2000); await snap();
  },
  async type(a) {
    const r = await rectOf(a.type); if (!r) return problem(`no box to type in: ${a.type}`);
    await snap(); LOG.taps.push({ f: LOG.frames.length - 1, x: r[0] + r[2] / 2, y: r[1] + r[3] / 2 });
    await p.focus(a.type);
    for (const ch of a.value) { await p.keyboard.type(ch); if (ch !== " ") await snap(); }
    await sleep(500); await snap();
  },
  async scrollTo(a) {   // smooth-scroll the sheet so the element sits near the top (a.off px below it)
    const d = await scroller(a.scrollTo, a.text);
    if (d === "fits") return snap();   // already on screen with nothing to scroll
    if (!Array.isArray(d)) return problem(`nothing to scroll to: ${a.scrollTo} ${a.text || ""}`);
    await smoothScroll(d[0], d[0] + d[1] - (a.off ?? 90), a.steps || 12);
  },
  async scroll(a) {
    const d = await scroller(a.scroll); if (d === "fits") return snap();
    if (!Array.isArray(d)) return problem(`no scrolling box: ${a.scroll}`);
    await smoothScroll(d[0], d[0] + a.by, a.steps || 14);
  },
  async ring(a) {   // point out what the voice names: an element, "you" (the location dot) or a place [lat, lon]
    let rect = null, dot = null;
    if (a.ring === "you") { const q = await pt(SPEC.you); if (Array.isArray(q)) dot = [q[0], q[1], a.r || 18]; }
    else if (Array.isArray(a.ring)) { const q = await pt(a.ring); if (Array.isArray(q)) dot = [q[0], q[1], a.r || 22]; }
    else rect = await rectOf(a.ring, a.text);
    if (!rect && !dot) return problem(`nothing to ring: ${JSON.stringify(a.ring)} ${a.text || ""}`);
    if (!LOG.frames.length) await snap();
    LOG.rings.push({ line: line.id, f: LOG.frames.length - 1, rect, dot, until: a.until || null }); save();
  },
  async hold(a) { const n = Math.max(1, Math.round((a.hold || 1) / 0.5)); for (let i = 0; i < n; i++) { await sleep(500); await snap(); } },
  async wait(a) {   // wait (off camera) until an element's text matches, e.g. a route that takes a while
    const t0 = Date.now(), max = (a.max || 120) * 1000;
    while (Date.now() - t0 < max) { const ok = await ev(([sel, text, F]) => !!eval(F)(sel, text), [a.wait, a.text, FIND]); if (ok === true) { await sleep(a.settle || 1500); return; } await sleep(1500); }
    problem(`waited ${a.max || 120} s and never saw ${a.wait} ${a.text || ""}`);
  },
  async js(a) { const r = await ev(a.js); if (r && r.err) problem(`js failed: ${r.err}`); await sleep(a.settle || 800); },
  async close() { await ev(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close())); await sleep(800); await snap(); },
  async mark(a) { line.marks = line.marks || {}; line.marks[a.mark] = LOG.frames.length - 1; save(); },
};

(async () => {
  const b = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--disable-gpu-rasterization", "--num-raster-threads=4"] });
  const you = SPEC.you || [49.7016, -123.1558];
  const ctx = await b.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: DSF, isMobile: true, hasTouch: true, timezoneId: SPEC.timezone || "America/Vancouver", serviceWorkers: "block", geolocation: { latitude: you[0], longitude: you[1] }, permissions: ["geolocation"] });
  // A first-time phone with the opening sheets already answered, the sport picked, the map style and any extra saved settings.
  const store = { "tf:welcomed": true, "tf:todayAuto": false, "tf:tipSeen": true, "tf:lang": SPEC.lang || "en", "tf:sport": SPEC.sport, "tf:aiOk": { ok: false, adult: false, at: 0 }, "tf:riskOk": { route: { v: 1 }, avy: 1, offtrail: 1 }, "tf:termsOk": { v: 9, at: 0 } };
  if (SPEC.base) { store["tf:basemap4"] = SPEC.base; store["tf:basemapMoto"] = SPEC.base; }
  Object.assign(store, SPEC.storage || {});
  await ctx.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v)); }, store);
  // A fixed clock, so daylight, "today" and opening hours look the same in every take.
  const clock = Date.parse(SPEC.clock || "2026-12-14T12:00:00-08:00");
  await ctx.addInitScript((at) => { const RD = Date, off = at - RD.now(); class FD extends RD { constructor(...a) { if (a.length === 0) super(RD.now() + off); else super(...a); } static now() { return RD.now() + off; } } window.Date = FD; }, clock);
  for (const [pat, body] of Object.entries(SPEC.answers || {})) await ctx.route(pat, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) }));   // made-up answers (e.g. simulated riders), always captioned as such
  p = await ctx.newPage(); p.on("dialog", (d) => d.accept()); p.on("pageerror", (e) => console.log("page error:", e.message.slice(0, 140)));
  await p.goto(SITE, { waitUntil: "load" }); await sleep(10000);
  // No animations or see-through blur: each frame shows the finished state, and the editor makes the motion.
  await p.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important;scroll-behavior:auto!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}" });
  await ev(([a, b]) => window.tfLeaflet && window.tfLeaflet.setView([a, b], 12, { animate: false }), you); await sleep(6000);
  for (const ln of SPEC.lines) {
    if (ln.clip || ln.frames) { LOG.lines.push({ id: ln.id, clip: ln.clip, frames: ln.frames }); continue; }   // real footage or fly-over frames: filmed elsewhere
    line = { id: ln.id, start: LOG.frames.length }; LOG.lines.push(line);
    console.log("line", ln.id);
    for (const a of ln.do || []) {
      const k = Object.keys(ACT).find((x) => x in a);
      if (!k) { problem(`unknown action ${JSON.stringify(a)}`); continue; }
      await ACT[k](a);
    }
    if (LOG.frames.length === line.start) await snap();   // a line always has at least one picture
    line.end = LOG.frames.length; save();
  }
  save(); console.log(`filmed ${LOG.frames.length} frames, ${LOG.problems.length} problems`); await b.close();
  if (LOG.problems.length) process.exitCode = 2;
})();
