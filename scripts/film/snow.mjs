// Film (branch only, not for main): the Snowmobile view feature clip (Brandywine), filmed in the iPhone simulator (stop-motion
// screenshots) or, with PLATFORM=web, in Chromium at iPhone size (a quick look before the long simulator run).
// Server and page bridge from scripts/film/terrain.mjs. PART=probe: today's Loam index at many riding spots, to pick
// where to film. PART=ui: the walk. PART=fly: the native 3D orbit over the loam-coloured trails.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { writeFileSync, mkdirSync, appendFileSync, readFileSync } from "node:fs";
import { join, extname, normalize, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

// PLATFORM=web: Chromium at iPhone size, to try this script without a simulator (no native parts).
const PLATFORM = ["ios", "web"].includes(process.env.PLATFORM) ? process.env.PLATFORM : "android";
const LANG = process.env.TF_LANG === "fr" ? "fr" : "en";
const APP = "com.allduf.trailfinder";
const SPORTS = (process.env.SPORTS || "mtb,ski,hike,fish,hunt,moto").split(",").map((x) => x.trim()).filter(Boolean);
const NAMES = { mtb: "MTB", ski: "Skiing", hunt: "Hunting", fish: "Fishing", moto: "Adventure moto", hike: "Hiking" };
const OUT = join(process.cwd(), "out", "film");
// One job can walk part of the sports (TAG names its files, so several jobs' results sit side by side); START=0 skips
// the first open and sign-in (done by the job with START=1), and the offline steps run only in the MTB part.
const TAG = (process.env.TAG || "all").replace(/[^a-z0-9-]/gi, "");
const START = process.env.START !== "0";
mkdirSync(join(OUT, "shots"), { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (c, t = 60000) => execSync(c, { encoding: "utf8", shell: "/bin/bash", stdio: ["ignore", "pipe", "pipe"], timeout: t, maxBuffer: 64 << 20 });
const tryp = (c, t) => { try { return sh(c, t); } catch { return ""; } };

// ---------- the site, with the page bridge ----------
const LIVE = "https://trailfinderapp.ca/";
const GEO = (process.env.GEO || "49.70,-123.135").split(",").map(Number);
const root = fileURLToPath(new URL("../../", import.meta.url));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png",
  ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".pbf": "application/x-protobuf", ".txt": "text/plain" };
const BRIDGE = `(() => {
  if (window.__sbs) return; window.__sbs = 1;
  const pid = Math.random().toString(36).slice(2), f = window.fetch.bind(window);
  const post = (p, b) => f(p, { method: "POST", body: JSON.stringify(b), keepalive: true }).catch(() => {});
  addEventListener("error", (e) => { if (e.message) post("/__log", { pid, msg: String(e.message).slice(0, 200) + " @" + String(e.filename || "").split("/").pop().split("?")[0] + ":" + e.lineno }); });
  addEventListener("unhandledrejection", (e) => post("/__log", { pid, msg: "promise: " + String(e.reason && (e.reason.message || e.reason) || "").split("\\n")[0].slice(0, 200) }));
  // The page's own alert / confirm boxes would stop the phone until tapped: answered yes here, and listed.
  window.alert = (m) => { post("/__box", { pid, msg: "alert: " + String(m).slice(0, 160) }); };
  window.confirm = (m) => { post("/__box", { pid, msg: "confirm: " + String(m).slice(0, 160) }); return true; };
  const ce = console.error; console.error = function (...a) { post("/__log", { pid, msg: "console: " + a.map((x) => String(x && x.message || x)).join(" ").split("\\n")[0].slice(0, 200) }); return ce.apply(this, a); };
  (async () => {
    for (;;) {
      let c;
      try { const r = await f("/__cmd?pid=" + pid, { cache: "no-store" }); if (r.status !== 200) { await new Promise((z) => setTimeout(z, 300)); continue; } c = await r.json(); }
      catch { await new Promise((z) => setTimeout(z, 1000)); continue; }
      let out;
      try { out = { id: c.id, value: await (0, eval)(c.code) }; } catch (e) { out = { id: c.id, error: String(e && e.message || e) }; }
      try { JSON.stringify(out); } catch { out = { id: c.id, value: null }; }
      await f("/__res", { method: "POST", body: JSON.stringify(out) }).catch(() => {});
    }
  })();
})();`;
let current = null, lastPoll = 0, seq = 0, pageErrors = [], boxes = [];
const queue = [], inflight = new Map(), polls = [];
const body = (req) => new Promise((r) => { let d = ""; req.on("data", (c) => d += c); req.on("end", () => { try { r(JSON.parse(d)); } catch { r({}); } }); });
function serveCmd(res, pid) {
  if (pid !== current) {
    // A new page (load or reload): commands sent to the old one never come back.
    current = pid;
    for (const [, w] of inflight) w.done({ error: "page reloaded" });
    inflight.clear();
  }
  lastPoll = Date.now();
  const c = queue.shift();
  if (c) { inflight.set(c.id, c); res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify({ id: c.id, code: c.code })); return; }
  const p = { res, pid, t: setTimeout(() => { polls.splice(polls.indexOf(p), 1); res.writeHead(204).end(); }, 15000) };
  polls.push(p);
}
function kick() {
  while (queue.length) {
    const p = polls.find((x) => x.pid === current);
    if (!p) return;
    polls.splice(polls.indexOf(p), 1); clearTimeout(p.t);
    const c = queue.shift();
    inflight.set(c.id, c);
    p.res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify({ id: c.id, code: c.code }));
  }
}
createServer(async (req, res) => {
  const u = new URL(req.url, "http://x");
  if (u.pathname === "/__sbs.js") { res.writeHead(200, { "content-type": "text/javascript", "cache-control": "no-store" }).end(BRIDGE); return; }
  if (u.pathname === "/__cmd") { serveCmd(res, u.searchParams.get("pid")); kick(); return; }
  if (u.pathname === "/__res") { const b = await body(req); const w = inflight.get(b.id); if (w) { inflight.delete(b.id); w.done(b); } res.writeHead(204).end(); return; }
  if (u.pathname === "/__box") { const b = await body(req); if (b.msg) boxes.push(b.msg); res.writeHead(204).end(); return; }
  if (u.pathname === "/__log") { const b = await body(req); if (b.msg && !NETWORK.test(b.msg)) pageErrors.push(b.msg); res.writeHead(204).end(); return; }
  let path, file;
  try { path = decodeURIComponent(u.pathname).replace(/^\/+/, "") || "index.html"; file = normalize(join(root, path)); }
  catch { res.writeHead(400).end(); return; }
  // Data files: the live site's (the data jobs keep them on the site-data branch; main's copies can be old, e.g.
  // data/app-build.json said build 32 and showed "New version of the app" on the iPhone simulator).
  if (/^data\//.test(path) && !(process.env.LOCAL_DATA || "").split(",").includes(path)) {
    try {
      const r = await fetch(LIVE + path + (u.search || ""));
      if (r.ok) { res.writeHead(200, { "content-type": r.headers.get("content-type") || "application/octet-stream" }).end(Buffer.from(await r.arrayBuffer())); return; }
    } catch {}
  }
  try {
    const rel = relative(root, file);
    if (!file.startsWith(root) || /^(\.git|\.github|scripts|supabase|ios-app|android-app|out|node_modules)(\/|$)/.test(rel)) throw new Error("not served");
    let data = await readFile(file);
    if (extname(file) === ".html") data = Buffer.from(String(data).replace(/<head([^>]*)>/i, `<head$1><script src="/__sbs.js"></script><script>(() => { const Z = "America/Vancouver", D = Date.prototype, F = Intl.DateTimeFormat; for (const k of ["toLocaleString", "toLocaleDateString", "toLocaleTimeString"]) { const o = D[k]; D[k] = function (l, opt) { return o.call(this, l, Object.assign({ timeZone: Z }, opt || {})); }; } Intl.DateTimeFormat = function (l, opt) { return new F(l, Object.assign({ timeZone: Z }, opt || {})); }; Intl.DateTimeFormat.prototype = F.prototype; Intl.DateTimeFormat.supportedLocalesOf = F.supportedLocalesOf; })();</script><script>(() => { const at = { coords: { latitude: ${GEO[0]}, longitude: ${GEO[1]}, accuracy: 10, altitude: 670, heading: null, speed: null, altitudeAccuracy: null }, timestamp: Date.now() }; const g = navigator.geolocation; if (g) { g.getCurrentPosition = (ok) => setTimeout(() => ok({ ...at, timestamp: Date.now() }), 50); g.watchPosition = (ok) => { setTimeout(() => ok({ ...at, timestamp: Date.now() }), 50); return 1; }; g.clearWatch = () => {}; } })();</script>`));
    // The service worker would keep old copies between runs: not in this test.
    if (path === "sw.js") data = Buffer.from("self.addEventListener('install', () => self.skipWaiting()); self.addEventListener('activate', (e) => e.waitUntil(self.registration.unregister()));");
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream", "cache-control": "no-store" }).end(data);
  } catch {
    try {
      const r = await fetch(LIVE + path + (u.search || ""));
      res.writeHead(r.status, { "content-type": r.headers.get("content-type") || "application/octet-stream" }).end(Buffer.from(await r.arrayBuffer()));
    } catch { res.writeHead(502).end(); }
  }
}).listen(8080, "127.0.0.1");   // the iPhone simulator and adb reverse both come in on the runner's own loopback
const NETWORK = /Failed to fetch|NetworkError|network error|aborted|AbortError|ERR_|Load failed|status of [45]\d\d|AJAXError|Failed to load resource|tile|WebGL|GL_|Unrecognized feature|Access-Control|CORS|Error injecting safe area CSS|cancelled|The network connection was lost|could not connect/i;

// What this script asks the page: an expression (a promise is waited for).
function js(code, ms = 45000) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    const t = setTimeout(() => { const i = queue.findIndex((c) => c.id === id); if (i >= 0) queue.splice(i, 1); inflight.delete(id); reject(new Error("the page didn't answer")); }, ms);
    queue.push({ id, code, done: (r) => { clearTimeout(t); r.error ? reject(new Error(r.error)) : resolve(r.value); } });
    kick();
  });
}
const jsq = (code, d = null) => js(code, 20000).catch(() => d);
async function pageUp(ms = 60000) {
  const t = Date.now();
  while (Date.now() - t < ms) { if (await js("document.readyState === 'complete' && !!document.getElementById('map')", 5000).catch(() => false)) return true; await sleep(1000); }
  return false;
}

// ---------- the phone ----------
const ios = PLATFORM === "ios" || PLATFORM === "web";
let web = null;
if (PLATFORM === "web") {
  const { chromium } = await import("playwright").catch(async () => (await import("node:module")).createRequire(import.meta.url)("playwright"));
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: Number(process.env.DSF || 1), serviceWorkers: "block", geolocation: { latitude: 50.11, longitude: -122.95 }, permissions: ["geolocation"] });
  web = { ctx, page: null, open: async () => { web.page = await ctx.newPage(); web.page.goto("http://localhost:8080/").catch(() => {}); } };
}
const phone = {
  shot(f) { if (web) return web.page ? web.page.screenshot({ path: f }).catch(() => {}) : null; ios ? tryp(`xcrun simctl io booted screenshot --type=png "${f}"`, 30000) : tryp(`adb exec-out screencap -p > "${f}"`, 30000); },
  launch() { if (web) { web.open(); return; } ios ? tryp(`xcrun simctl launch booted ${APP}`) : tryp(`adb shell am start -W -n ${APP}/.MainActivity`); },
  kill() { if (web) { if (web.page) web.page.close().catch(() => {}); return; } ios ? tryp(`xcrun simctl terminate booted ${APP}`) : tryp(`adb shell am force-stop ${APP}`); },
  // Android's own Back button (iPhones have none: the page's own close buttons are used there, as a person would).
  back() { if (!ios) tryp("adb shell input keyevent KEYCODE_BACK"); },
  crashed() {
    if (web) return "";
    if (PLATFORM === "ios") { const pid = tryp(`xcrun simctl spawn booted launchctl list | grep UIKitApplication:${APP}`).trim().split(/\s+/)[0]; return /^\d+$/.test(pid || "") ? "" : "the app isn't running"; }
    // Asked twice, a second apart, filtered on the phone: the whole dump can come back cut or empty mid-transition.
    const front = () => /com\.allduf\.trailfinder/.test(tryp("adb shell \"dumpsys activity activities | grep -E 'ResumedActivity|topResumedActivity'\""));
    if (!front() && (execSync("sleep 1"), !front())) return "the app went to the background";
    const c = tryp("adb logcat -d -b crash").trim();
    return c && c !== phone._c ? ((phone._c = c), "APP CRASHED: " + (c.match(/(?:Exception|Error|signal)[^\n]*/) || [c.slice(-160)])[0].slice(0, 200)) : "";
  },
};

// ---------- steps ----------
const steps = [];
const save = (extra = {}) => { try { writeFileSync(join(OUT, `steps-${TAG}.json`), JSON.stringify({ platform: PLATFORM, lang: LANG, steps, ...extra }, null, 1)); } catch {} };
let sport = "start";
const slug = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
// Bars and sheets over the map with their own close or Cancel button (Plan a route, a square to pick or save, ...).
const CLOSERS = ".plan-x, #boxCancel, [data-sq-x], [aria-label=Close]:not(#lmClose), [aria-label=Fermer]:not(#lmClose)";
// What the page shows now, the same way on both phones: so pair.py can list what differs.
const STATE = `(() => {
  const vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden" && !e.closest("[hidden]");
  const txt = (e) => (e.getAttribute("aria-label") || e.textContent || e.title || "").replace(/\\s+/g, " ").trim().slice(0, 50);
  const open = [...document.querySelectorAll("dialog[open]")].map((d) => "dialog." + ((d.className || d.id || "?") + "").split(" ")[0]);
  const hub = document.getElementById("hub"); if (hub && !hub.hidden) open.push("hub");
  const lm = document.getElementById("layersMenu"); if (lm && !lm.hidden) open.push("layers");
  const rk = document.getElementById("tfRisk"); if (rk && vis(rk)) open.push("trip sheet");
  document.querySelectorAll(${JSON.stringify(CLOSERS)}).forEach((b) => { if (vis(b) && !b.closest("dialog, #hub, #layersMenu")) open.push("bar:" + (b.id || b.className)); });
  const top = [...document.querySelectorAll("dialog[open]")].pop() || (hub && !hub.hidden ? hub : document.body);
  const buttons = [...top.querySelectorAll("button, a[href], [role=button], input[type=checkbox], select")].filter(vis).map(txt).filter(Boolean);
  const wide = document.documentElement.scrollWidth - innerWidth;
  const C = window.Capacitor, nat = window.tfNative;
  return { open, buttons: [...new Set(buttons)].slice(0, 80), wide: wide > 2 ? wide : 0, sport: (document.getElementById("sport") || {}).value || "",
    base: (document.getElementById("basemap") || {}).value || "", web3d: !!document.querySelector("#map.is3d, .is3d"),
    native3d: !!(nat && nat.isOpen && nat.isOpen()), lang: document.documentElement.lang || "", w: innerWidth, h: innerHeight,
    platform: C && C.getPlatform ? C.getPlatform() : "web", title: (top.querySelector("h1, h2, h3, b") || {}).textContent || "" };
})()`;
async function step(name, fn, settle = 1500) {
  const key = `${sport}/${slug(name)}`;
  const e0 = pageErrors.length, b0 = boxes.length;
  let note = "";
  try { const r = await fn(); if (typeof r === "string") note = r; } catch (e) { note = String(e.message || e).split("\n")[0].slice(0, 200); }
  await sleep(settle);
  const problems = [];
  if (note) problems.push(note);
  const c = phone.crashed();
  if (c) { problems.push(c); phone.launch(); await pageUp(); }
  const state = await jsq(STATE, {});
  if (state && state.wide) problems.push(`page is ${state.wide} px wider than the screen`);
  problems.push(...pageErrors.slice(e0));
  const file = `${TAG}-${String(steps.length + 1).padStart(3, "0")}-${key.replace("/", "-")}.png`;
  await phone.shot(join(OUT, "shots", file));
  if (state && boxes.length > b0) state.boxes = boxes.slice(b0);
  steps.push({ key, name: `${NAMES[sport] || "Start"} › ${name}`, ok: !problems.length, problems, shot: file, state });
  save();   // as it goes: a job stopped at its time limit still leaves what it saw
  console.log(`${problems.length ? "✗" : "✓"} ${key}${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
const click = (sel, i = 0) => js(`(() => { const b = document.querySelectorAll(${JSON.stringify(sel)})[${i}]; if (!b) return "not found: ${sel.replace(/"/g, "'")}"; b.scrollIntoView({ block: "center" }); b.click(); return ""; })()`).catch((e) => `couldn't tap ${sel}: ${e.message}`);
// Close what's open, the way each phone does: Android's Back button; on the iPhone the page's own close button (a
// person can't press Back there), else Escape, else the Map tab. Records when an iPhone card had no close button.
const OPEN = `(() => { const vis = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden" && !e.closest("[hidden], dialog:not([open])");
  const o = [...document.querySelectorAll("dialog[open]")].map((d) => d.className || d.id); const h = document.getElementById("hub"); if (h && !h.hidden) o.push("hub");
  const l = document.getElementById("layersMenu"); if (l && !l.hidden) o.push("layers"); const r = document.getElementById("tfRisk"); if (r && r.getClientRects().length) o.push("trip");
  [...document.querySelectorAll(${JSON.stringify(CLOSERS)})].filter((b) => vis(b) && !b.closest("dialog, #hub, #layersMenu")).forEach((b) => o.push("bar:" + (b.id || b.className)));
  return o; })()`;
const CLOSE_IOS = `(() => {
  const vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden";
  const CL = /^(×|✕|✖|x|close|fermer|done|ok|terminé|back|retour|‹|←|not now|pas maintenant|cancel|annuler|got it|compris|later|plus tard)$/i;
  const pick = (root) => [...root.querySelectorAll("button, [role=button], a")].filter(vis).find((b) => CL.test((b.getAttribute("aria-label") || b.textContent || "").trim()) || /close|dismiss/i.test(b.className + " " + (b.dataset ? Object.keys(b.dataset).join(" ") : "")));
  const dlg = [...document.querySelectorAll("dialog[open]")].pop();
  if (dlg) { const b = pick(dlg); if (b) { b.click(); return "button"; } dlg.close(); return "no close button in " + ((dlg.className || dlg.id) + "").split(" ")[0]; }
  const rk = document.getElementById("tfRisk"); if (rk && rk.getClientRects().length) { const b = pick(rk); if (b) { b.click(); return "button"; } }
  const lm = document.getElementById("layersMenu"); if (lm && !lm.hidden) { const b = document.getElementById("lmClose") || pick(lm); if (b) { b.click(); return "button"; } }
  const bar = [...document.querySelectorAll(${JSON.stringify(CLOSERS)})].filter((b) => vis(b) && !b.closest("dialog, #hub, #layersMenu")).pop();
  if (bar) { bar.click(); return "button"; }
  const hub = document.getElementById("hub");
  if (hub && !hub.hidden) { const m = document.querySelector("#tabbar [data-nav=map]"); if (m) { m.click(); return "map tab"; } }
  document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true, cancelable: true }));
  return "escape";
})()`;
const iosNoClose = [];
async function closeAll(what) {
  for (let i = 0; i < 5; i++) {
    const o = await jsq(OPEN, []);
    if (!o || !o.length) return;
    if (ios) { const r = await jsq(CLOSE_IOS, ""); if (r && /^no close/.test(r)) iosNoClose.push(`${what}: ${r}`); await sleep(900); }
    else { phone.back(); await sleep(1100); if (phone.crashed()) { iosNoClose.push(`${what}: Android Back put the app in the background (still open: ${o.join(", ").slice(0, 80)}; Back pressed ${i + 1}x)`); phone.launch(); await pageUp(); } }
  }
  // Still open: whatever it takes, so the next step starts clean.
  await jsq(`(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); const m = document.querySelector("#tabbar [data-nav=map]"); if (m) m.click(); })()`);
  await sleep(600);
}

// A real finger on Android (the 3D button opens native 3D only for a real tap there); on the iPhone a page click goes the
// same way (native-map.js claim) on a build that draws everything natively.
let topPx = null;
async function tap(sel) {
  if (ios) return click(sel);
  const r = await js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: "center" }); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, dpr: devicePixelRatio, ih: innerHeight }; })()`);
  if (!r) return `not found: ${sel}`;
  if (topPx == null) {
    topPx = 0;
    await jsq(`(() => { window.__tapY = null; const d = document.createElement("div"); d.id = "__probe"; d.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:transparent";
      d.addEventListener("touchstart", (e) => { window.__tapY = e.touches[0].clientY; e.preventDefault(); e.stopPropagation(); }, { passive: false }); document.body.append(d); })()`);
    const y = Math.round(r.ih * r.dpr * 0.45);
    tryp(`adb shell input tap 20 ${y}`);
    await sleep(800);
    const cy = await jsq("window.__tapY");
    await jsq(`document.getElementById("__probe")?.remove()`);
    if (cy != null) topPx = Math.round(y - cy * r.dpr);
  }
  tryp(`adb shell input tap ${Math.round(r.x * r.dpr)} ${Math.round(r.y * r.dpr + topPx)}`);
  return "";
}
const agree = () => jsq(`(() => { const b = document.querySelector("#tfRisk [data-rk=ok]"); if (b && b.getClientRects().length) { b.click(); return true; } return false; })()`, false);
const closeNative = () => jsq(`(() => { const C = window.Capacitor, T = C && (C.Plugins.TrailMap || (C.registerPlugin && C.registerPlugin("TrailMap"))); return T && T.close ? T.close().then(() => true, () => false) : false; })()`, false);

// ---------- filming: the avalanche map tutorial (branch only) ----------
// Stop-motion: every frame is a simulator screenshot taken once the phone has settled. Page taps are page clicks; the
// native card's own buttons and a slope tap go through the film-only "film" key in NativeAvalanche.swift (this branch).
// out/film/f/NNNNN.png + out/film/avy-log.json { marks, taps } (taps: frame, x, y in points; the finger is drawn later).
const T = () => Date.now();
const note = [];
const log = (s) => { console.log(s); note.push(s); writeFileSync(join(OUT, "notes.txt"), note.join("\n") + "\n"); };
const FD = join(OUT, "f"); mkdirSync(FD, { recursive: true });
const L = { marks: {}, taps: [], rects: {}, drags: [], moves: [] };
let fi = 0;
const saveL = () => writeFileSync(join(OUT, "avy-log.json"), JSON.stringify(L, null, 1));
const snap = async () => { const f = join(FD, String(fi).padStart(5, "0") + ".png"); if (web) await web.page.screenshot({ path: f }).catch(() => {}); else tryp(`xcrun simctl io booted screenshot --type=png "${f}"`, 30000); fi++; saveL(); };
const mark = (n) => { L.marks[n] = fi; saveL(); log(`mark ${n} ${fi}`); };
const cam = (c) => jsq(`Capacitor.Plugins.TrailMap.layer({ key: "under", data: ${JSON.stringify(JSON.stringify({ cam: c }))} }).then(() => true, (e) => String(e))`, "no answer");
const film = (o) => jsq(`Capacitor.Plugins.TrailMap.layer({ key: "avy", data: ${JSON.stringify(JSON.stringify({ film: o }))} }).then(() => true, (e) => String(e))`, "no answer");
const rect = (sel) => jsq(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, t: r.top, b: r.bottom }; })()`);
const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
const SET = Number(process.env.SETTLE || 900);
async function ptap(sel, wait = 2500, name = sel) {
  const r = await rect(sel);
  L.taps.push({ f: fi, x: r && r.x, y: r && r.y, name }); await snap();
  const c = await click(sel); if (c) log(`tap ${sel}: ${c}`);
  await sleep(wait); await snap();
}
async function ntap(name, o, wait = 2500) { L.taps.push({ f: fi, x: null, y: null, name, native: true }); await snap(); log(`film ${name}: ${await film(o)}`); await sleep(wait); await snap(); }
const scroller = `(() => { let s = document.getElementById("avCard"); while (s && !(s.scrollHeight > s.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(s).overflowY))) s = s.parentElement; window.__sc = s; return s ? s.scrollTop : null; })()`;
async function scrollBy(dy, k) {
  const y0 = await jsq(scroller, null); if (y0 == null) { log("no scroller"); return; }
  for (let i = 1; i <= k; i++) { await jsq(`(window.__sc.scrollTop = ${Math.round(y0 + dy * ease(i / k))}, 1)`); await sleep(150); await snap(); }
}
async function camSeq(name, n, at, settle = SET, from = 0, to = n) {
  mark(name);
  await cam(at(from / (n - 1))); await sleep(5000);
  const t0 = T();
  for (let i = from; i < to; i++) { await cam(at(i / (n - 1))); await sleep(settle); await snap(); }
  log(`${name}: ${n} frames in ${Math.round((T() - t0) / 1000)} s`);
}

// ---------- the Snowmobile view clip (branch only) ----------
// PART=fly: native 3D fly-in from Whistler to the Brandywine bowls with the Snowmobile view on. PART=ui: the walk:
// Snowmobile button, a closed zone's box, plain forest roads, the club pin's card, the club's two webcams.
const CLUB = [50.06097, -123.11351], ZONE = [50.0459, -123.1742];
const hold = async (n, ms = 300) => { for (let i = 0; i < n; i++) { await sleep(ms); await snap(); } };
const TEXT = (sel) => jsq(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? e.innerText.replace(/\\s+\\n/g, "\\n").slice(0, 3000) : null; })()`, null);
const DLG = () => jsq(`(() => { const d = [...document.querySelectorAll("dialog[open]")].pop(); return d ? (d.className || d.id) + ": " + d.innerText.slice(0, 2500) : null; })()`, null);
const native = () => jsq(`!!(window.tfNative && window.tfNative.isOpen && window.tfNative.isOpen())`, false);
// Scrolls whatever scrolls around sel by dy px, eased over k frames.
async function scrollIn(sel, dy, k = 30) {
  const y0 = await jsq(`(() => { let s = document.querySelector(${JSON.stringify(sel)}); while (s && !(s.scrollHeight > s.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(s).overflowY))) s = s.parentElement; window.__sc = s; return s ? s.scrollTop : null; })()`, null);
  if (y0 == null) { log("no scroller for " + sel); return; }
  for (let i = 1; i <= k; i++) { await jsq(`(window.__sc.scrollTop = ${Math.round(y0 + dy * ease(i / k))}, 1)`); await sleep(120); await snap(); }
}
// Scrolls so sel sits near the top of its scroller (off px below the top).
async function scrollToEl(sel, off = 60, k = 30) {
  const dy = await jsq(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; let s = e.parentElement; while (s && !(s.scrollHeight > s.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(s).overflowY))) s = s.parentElement; if (!s) return null; return Math.round(e.getBoundingClientRect().top - s.getBoundingClientRect().top - ${off}); })()`, null);
  if (dy == null) { log("can't scroll to " + sel); return; }
  // Small steps (at most about 12 px a picture, alex 2026-12-15: blurry or jumpy scrolls), logged as a scroll for the video maker.
  if (Math.abs(dy) > 6) { const f0 = fi; await scrollIn(sel, dy, Math.max(k, Math.ceil(Math.abs(dy) * 1.5 / 12))); L.moves.push({ from: f0, to: fi, scroll: true }); saveL(); }
}
let C0 = null;
// The camera: native 3D on the phone, the flat map in the web try-out.
// alex 2026-12-15: every camera move at one height above sea level, like the fly-in: scripts/film/walkcam.json (from
// /tmp/fc/walkcam.py) holds each shot's view and each move's frames; a target with v: uses them.
const WC = (() => { try { return JSON.parse(readFileSync(join(process.cwd(), "scripts/film/walkcam.json"), "utf8")); } catch { return { views: {}, moves: {} }; } })();
let CUR = null;
async function look(c) {
  if (!web && c && c.v && WC.views[c.v] && (await native())) { CUR = c.v; return cam(WC.views[c.v]); }
  if (!web && (await native())) return cam(c); return jsq(`(window.tfLeaflet.setView([${c.lat}, ${c.lon}], ${Math.round(c.zoom)}, { animate: false }), 1)`); }
async function move(name, to, n, settle = SET) {
  const seq = !web && to.v && CUR && WC.moves[`${CUR}>${to.v}`];
  if (seq) { mark(name); for (const f of seq) { await cam(f); await sleep(settle); await snap(); } CUR = to.v; C0 = to; log(`${name}: level ${seq.length}`); return; }
  const from = C0 || to; mark(name);
  const lerp = (a, b, u) => a + (b - a) * u;
  for (let i = 1; i <= n; i++) { const u = ease(i / n); await look({ lat: lerp(from.lat, to.lat, u), lon: lerp(from.lon, to.lon, u), zoom: lerp(from.zoom, to.zoom, u), bearing: lerp(from.bearing || 0, to.bearing || 0, u) }); await sleep(settle); await snap(); }
  C0 = to;
}
async function rectMark(name, sel) { L.rects[name] = { f: fi, r: await rect(sel) }; saveL(); }
const viewBtn = (k) => `#skViews [data-view=${k}]`;
const pressed = (k) => jsq(`(document.querySelector(${JSON.stringify(viewBtn(k))}) || {}).getAttribute && document.querySelector(${JSON.stringify(viewBtn(k))}).getAttribute("aria-pressed") === "true"`, false);
// A Leaflet marker found by its title, tapped the way the map does (its own click handler).
const tapMarker = (title) => jsq(`(() => { let hit = null; window.tfLeaflet.eachLayer((l) => { if (!hit && l.options && l.options.title === ${JSON.stringify(title)} && l.fire) hit = l; }); if (!hit) return "no marker"; hit.fire("click", { latlng: hit.getLatLng(), originalEvent: new MouseEvent("click") }); return "ok"; })()`, "no answer");
(async () => {
  if (web) await web.ctx.addInitScript(() => { try { localStorage.setItem("tf:welcomed", "true"); } catch {} });
  phone.launch();
  for (let i = 0; i < 4 && !(await pageUp(i ? 60000 : 120000)); i++) { phone.kill(); await sleep(2000); phone.launch(); }
  await sleep(3000);
  await jsq(`(() => { localStorage.setItem("tf-admin", "1"); localStorage.setItem("tf:welcomed", "true"); localStorage.setItem("tf:todayAuto", "false"); localStorage.setItem("tf:lang", "en"); localStorage.setItem("tf:sport", JSON.stringify("ski")); localStorage.removeItem("tf:filmExample"); location.reload(); })()`);
  await sleep(4000); await pageUp();
  await jsq(`(() => { const b = document.querySelector("dialog.tf-terms [data-terms=ok]"); if (b) b.click(); })()`);
  await closeAll("start");
  await jsq(`document.getElementById("firstTipOk") && document.getElementById("firstTipOk").click()`);
  if ((await jsq(`document.getElementById("sport").value`, "")) !== "ski") { await click("#sportMapBtn"); await sleep(800); await click("#sportMenu [data-sport=ski]"); await sleep(6000); await closeAll("ski"); }
  const wnOk = () => jsq(`(() => { const b = document.querySelector("dialog[open] .wn-ok"); if (b) { b.click(); return 1; } return 0; })()`, 0);
  for (let i = 0; i < 6; i++) { if (await wnOk()) break; await sleep(1500); }
  if (await agree()) await sleep(1500);
  const PART = process.env.PART || "ui";
  // Snowmobile view off for the start of the walk (the tap turns it on on film); on for the fly-in. Touring off: one idea.
  if (await pressed("tour")) { await click(viewBtn("tour")); await sleep(1500); }
  const want = PART !== "ui" && PART !== "start";
  if ((await pressed("sled")) !== want) { await click(viewBtn("sled")); await sleep(2500); }
  log("views: " + (await TEXT("#skViews")) + " sled on: " + (await pressed("sled")));
  await jsq(`window.tfLeaflet.setView([${CLUB[0]}, ${CLUB[1]}], 13, { animate: false })`); await sleep(6000);
  // Native 3D (Skiing opens in 3D on phones; the 3D button if not).
  if (!web) {
    if (!(await native())) { await click("#btn3d"); await sleep(3000); if (await agree()) { await sleep(1500); if (!(await native())) await click("#btn3d"); } }
    await sleep(12000); log("native open: " + (await native()));
  }
  await wnOk();
  await jsq(`(() => { const s = document.createElement("style"); s.textContent = "*, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; }"; document.head.append(s); return 1; })()`);
  if (PART === "fly") {
    await jsq(`(() => { const s = document.createElement("style"); s.id = "__clean"; s.textContent = "body > *:not(#map) { visibility: hidden !important; } #map .leaflet-control-container { visibility: hidden !important; }"; document.head.append(s); return 1; })()`);
    // alex 2026-12-14: the screen's centre follows the valley floor (Hwy 99, then the Brandywine trail), the camera stays
    // at one height above sea level (4,000 m; his own recorded path: down the
    // valley from Cheakamus, past the staging area, then up to the Brandywine bowls, the riding zone, at the end), and
    // facing forward. The native camera has no height setting (its centre sits on the ground), so scripts/film/flycam.json
    // (worked out from the same elevation tiles as the map) gives, for every frame, the spot where the 25-degree-down view
    // meets the ground and the zoom that puts the camera at that height.
    const FC = JSON.parse(readFileSync(join(process.cwd(), "scripts/film/flycam.json"), "utf8")), NF = FC.length;
    const atF = (u) => FC[Math.min(NF - 1, Math.round(u * (NF - 1)))];
    for (let i = 0; i < 12 && (await jsq("1", null)) !== 1; i++) await sleep(5000);   // the page answers first (2026-12-15)
    log("cam first: " + (await cam(FC[0]))); await sleep(15000);
    await camSeq("fly", NF, atF, Number(process.env.FSET || 1100), Number(process.env.FROM || 0), Number(process.env.TO || NF));
    const pos = () => [FC[NF - 1].lat, FC[NF - 1].lon];
    log("fly end " + JSON.stringify(pos()));
    mark("END"); log("done, frames " + fi); process.exit(0);
  }
  // ---- the walk, in the order of a day out: park, pay, ride (alex 2026-12-13) ----
  const tapClub = () => jsq(`(() => { let hit = null; window.tfLeaflet.eachLayer((l) => { if (!hit && l.options && l.options.tfSub === "Powder Mountain Snowmobile Club" && l.fire) hit = l; }); if (!hit) return "no marker"; hit.fire("click", { latlng: hit.getLatLng(), originalEvent: new MouseEvent("click") }); return "ok"; })()`, "no answer");
  const centerTap = async (name) => { L.taps.push({ f: fi, x: null, y: null, name, center: true }); await snap(); };
  const PARKPT = [50.05, -123.1129];
  // Up the trail from the staging area toward 4 Corners and the Brandywine bowls, the alpine at the top of the screen.
  // The biggest glacier on the Brandywine Mountain side (RGI 6.0, 1.56 km2, 1,569 to 2,158 m): a point inside it.
  const BOWL = (() => { try { const w = JSON.parse(readFileSync(join(process.cwd(), "data/webcams.json"), "utf8")); const L0 = Array.isArray(w) ? w : (w.cams || w.list || Object.values(w).find(Array.isArray) || []); const c = L0.find((x) => x && x.id === "pmsc-brandywine-bowl"); if (c) return [c.lat, c.lon]; } catch {} return [50.08987, -123.18129]; })();
  const GLAC = [50.1209, -123.216], GLAC_CAM = { v: "GLACV", lat: 50.1209, lon: -123.216, zoom: 13.2, bearing: -40 };
  const CREV = [50.18208, -123.29275], CREV_CAM = { v: "CREVV", lat: CREV[0], lon: CREV[1], zoom: 13.0, bearing: -40 };
  const ROADS = { v: "ROADSV", lat: 50.075, lon: -123.155, zoom: 12.8, bearing: -35 };
  async function zonePark() {
    // 7. A closed zone.
    await move("to_zone", { v: "ZONEV", lat: ZONE[0], lon: ZONE[1], zoom: 12.8, bearing: -25 }, 24); await hold(3, 500);
    await centerTap("zone");
    log("zone: " + (await jsq(`window.tfSledZones ? window.tfSledZones.load().then(() => (window.tfSledZones.open(${ZONE[0]}, ${ZONE[1]}), 1)) : "no tfSledZones"`, "no answer")));
    await sleep(2500); await snap(); mark("zone_box"); await hold(10);
    log("zone box: " + (await DLG()));
    await closeAll("zone"); await sleep(1500); await snap();
    // 8. A park and its snowmobile rule (Brandywine Falls Park).
    await move("to_park", { v: "PARKV", lat: PARKPT[0], lon: PARKPT[1], zoom: 13.6, bearing: -25 }, 24); await hold(3, 500);
    await centerTap("park");
    log("park: " + (await jsq(`window.tfSledZones ? ((window.tfSledZones.loadAll || window.tfSledZones.load)().then(() => (window.tfSledZones.open(${PARKPT[0]}, ${PARKPT[1]}), 1))) : "no tfSledZones"`, "no answer")));
    await sleep(2500); await snap(); mark("park_box"); await hold(10);
    log("park box: " + (await DLG()));
    await closeAll("park"); await sleep(1500); await snap();
  }
const CREVDIAG = () => jsq(`(() => { const m = window.tfLeaflet; if (!m) return "no map"; const c = m.getCenter(); let pin = null; m.eachLayer((l) => { if (l.options && /Calpow/.test(l.options.title || "")) pin = l; }); const at = [${CREV[0]}, ${CREV[1]}]; const seen = window.tfSeen ? window.tfSeen(2) : null; return JSON.stringify({ c: [+c.lat.toFixed(4), +c.lng.toFixed(4)], z: +m.getZoom().toFixed(2), pin: !!pin, hidden: !!(pin && window.tfPinSpread && window.tfPinSpread.hidden(pin)), inBounds: m.getBounds().pad(0.3).contains(at), inSeen: seen ? seen.contains(at) : null }); })()`, "no answer");
  // Film camera (branch only): the native map tells the page its sea-level centre, km past what is on screen, and the
  // page leaves out a report pin outside its own view (alex 2026-12-15: the pin vanished as the voice named it). The
  // crevasse view (CREVV, walkcam.py) is framed so that centre stays near enough: this logs whether the pin is there.
  async function crevPin() { log("crev diag: " + (await CREVDIAG())); }
  async function camShot() {
    // 9. The club's webcam in the Brandywine Bowl (alex 2026-12-14: the bowl's cam, up in the riding zone).
    await move("to_cam", { v: "BOWLV", lat: BOWL[0], lon: BOWL[1], zoom: 14.0, bearing: -60 }, 30); await hold(3, 500);
    await centerTap("cam");
    log("cam: " + (await jsq(`window.tfWebcams ? window.tfWebcams.open("pmsc-brandywine-bowl").then(() => 1) : "no tfWebcams"`, "no answer")));
    await sleep(8000); await snap(); mark("cam1"); await hold(12);
    log("cam1 box: " + (await DLG()));
    await jsq(`(() => { const im = document.querySelector("dialog[open] img"); return im ? { src: im.src.slice(0, 120), ok: im.complete && im.naturalWidth > 0 } : null; })()`).then((r) => log("cam1 picture: " + JSON.stringify(r)));
    await closeAll("cams"); await sleep(1500); await snap();
  }
  async function alpEnd() {
    // 11. Avalanche risk on (Layers), then the alpine on the 3D map, zoomed out a bit (alex 2026-12-14).
    await ptap("#layersBtn", 2500, "layers"); mark("layers");
    await scrollToEl("#avyBtn", 160, 16); await rectMark("avy_btn", "#avyBtn");
    await ptap("#avyBtn", 2500, "avy_btn"); mark("avy_on"); await hold(3);
    log("avy on: " + (await jsq(`document.getElementById("avyBtn").getAttribute("aria-pressed")`, null)));
    await click("#layersBtn"); await sleep(1500); await snap();
    await ptap("#tabbar [data-nav=map]", 4000, "map_tab2");
    // alex 2026-12-14: Brandywine Meadows, looking up at the alpine.
    // His screenshot 12-14: Brandywine Mountain left, Metal Dome right, Calpow and Ring Mountain on top, zoomed out.
    await move("to_alp", { v: "ALPV", lat: 50.100, lon: -123.200, zoom: 12.2, bearing: -35 }, 40);
    await sleep(20000); await snap(); mark("alp"); await hold(14, 500);
    if (PART === "alp") {   // a second, wider framing to pick from in the edit
      await move("to_alp2", { v: "ALP2V", lat: 50.103, lon: -123.205, zoom: 11.9, bearing: -35 }, 30);
      await sleep(20000); await snap(); mark("alp2"); await hold(14, 500);
    }
    log("alp native card: " + (await jsq(`(() => { const c = document.getElementById("avCard"); return c ? (c.hidden ? "hidden" : c.innerText.slice(0, 300)) : null; })()`, null)));
    mark("END"); log("done, frames " + fi); process.exit(0);
  }
  // PART=alp: only the ending (step 11), from where step 9 left the camera, to film it again on its own.
  if (PART === "alp" && process.env.ONLY === "crev") {   // only the crevasse report shot, from the same view
    await click("#tabbar [data-nav=map]"); await sleep(3000);
    await look(CREV_CAM); await sleep(20000); await crevPin(); await snap(); mark("crev"); await hold(8, 500);
    await centerTap("crev");
    log("crev: " + (await jsq(`fetch("data/crevasse-reports.json").then((r) => r.json()).then((d) => { const x = (d.reports || d.list || []).find((r) => Math.abs(r.lat - ${CREV[0]}) < 1e-4 && Math.abs(r.lon - ${CREV[1]}) < 1e-4); if (!x || !window.tfGlaciers || !window.tfGlaciers.openReport) return "no report"; window.tfGlaciers.openReport(x); return x.title; })`, "no answer")));
    await sleep(2500); await snap(); mark("crev_box"); await hold(10);
    log("crev box: " + (await DLG()));
    await closeAll("crev"); await sleep(1500); await snap(); await hold(3);
    mark("END"); log("done, frames " + fi); process.exit(0);
  }
  if (PART === "alp") {
    // Step 6 again (alex 2026-12-14: look up the trail toward the alpine), from where step 5 left the camera, then the
    // move to step 7's zone; the edit puts these in place of the walk's.
    await click("#tabbar [data-nav=map]"); await sleep(3000);   // the sheet down, as in the walk
    await look({ v: "CLUBV", lat: CLUB[0], lon: CLUB[1], zoom: 14.2, bearing: -10 }); await sleep(12000); mark("club_cam"); await hold(3);
    await move("to_roads", ROADS, 36); await sleep(15000); await snap(); mark("roads"); await hold(8, 500);
    // Steps 7 and 8 again (alex 2026-12-15: Mount Brew named while it wasn't on screen): the zone tapped from the view
    // that shows it, then the park.
    await zonePark();
    await camShot();
    // Then the glaciers above the bowls (alex 2026-12-14), then 10 and 11.
    log("glacier layer on: " + (await jsq(`!!(window.tfSki && window.tfSki.layerOn && window.tfSki.layerOn("glacier"))`, null)));
    await move("to_glac", GLAC_CAM, 36); await sleep(15000); await snap(); mark("glac"); await hold(8, 500);
    await centerTap("glac");
    log("glacier spot: " + (await jsq(`window.tfGlaciers ? window.tfGlaciers.ensure(${GLAC[0]}, ${GLAC[1]}).then(() => (window.tfSkiSpot(${GLAC[0]}, ${GLAC[1]}), !!window.tfGlaciers.at(${GLAC[0]}, ${GLAC[1]}))) : "no tfGlaciers"`, "no answer")));
    await sleep(4000); await snap();
    await scrollToEl("#skSpotGlac", 140, 16); await sleep(1500); await snap(); mark("glac_card"); await hold(10); await rectMark("glac_card", "#skSpotGlac");
    log("glacier card: " + (await TEXT("#skSpotGlac")));
    // Report a crevasse or an avalanche from This spot (alex 2026-12-16, PR 1382): the box under the glacier line.
    await sleep(2000); await scrollToEl("#skSpotRep", 140, 16); await sleep(1500); await snap(); mark("glac_rep"); await hold(10); await rectMark("glac_rep", "#skSpotRep");
    log("report box: " + (await TEXT("#skSpotRep")));
    await closeAll("spot"); await click("#tabbar [data-nav=map]"); await sleep(2500); await snap(); mark("glac_end"); await hold(2);
    // The tap moved the map to the spot: back to the glacier view first, so the next move starts where it left off.
    await look(GLAC_CAM); await sleep(10000); await snap(); mark("glac_back"); await hold(2);
    // Reported crevasses (alex 2026-12-15, PR 1336): the report pin north of Mount Cayley and its box.
    await move("to_crev", CREV_CAM, 36); await sleep(15000); await crevPin(); await snap(); mark("crev"); await hold(8, 500);
    log("crevasse pins: " + (await jsq(`document.querySelectorAll(".leaflet-marker-icon[title*='Calpow'], [title*='Calpow']").length`, null)));
    await centerTap("crev");
    log("crev: " + (await jsq(`fetch("data/crevasse-reports.json").then((r) => r.json()).then((d) => { const x = (d.reports || d.list || []).find((r) => Math.abs(r.lat - ${CREV[0]}) < 1e-4 && Math.abs(r.lon - ${CREV[1]}) < 1e-4); if (!x || !window.tfGlaciers || !window.tfGlaciers.openReport) return "no report"; window.tfGlaciers.openReport(x); return x.title; })`, "no answer")));
    await sleep(2500); await snap(); mark("crev_box"); await hold(10);
    log("crev box: " + (await DLG()));
    await closeAll("crev"); await sleep(1500); await snap();
    await ptap("#tabbar [data-nav=ski]", 3000, "ski_tab2"); await scrollToEl("#avCard", 110, 16); mark("avy"); await hold(12);
    await alpEnd();
  }
  // 1. The map at Brandywine, Snowmobile view off (the end of the fly-in).
  { const FC = JSON.parse(readFileSync(join(process.cwd(), "scripts/film/flycam.json"), "utf8")), e = FC[FC.length - 1]; C0 = { v: "FLYEND", lat: e.lat, lon: e.lon, zoom: e.zoom, bearing: e.bearing > 180 ? e.bearing - 360 : e.bearing }; }
  await look(C0); await sleep(10000);
  // The page can be busy for a while after native 3D opens (2026-12-15 run: the first taps got no answer).
  for (let i = 0; i < 12 && (await jsq("1", null)) !== 1; i++) await sleep(5000);
  await sleep(PART === "start" ? 15000 : 0);
  mark("map"); await hold(4);
  // 2. Skiing, Snowmobile.
  await ptap("#tabbar [data-nav=ski]", 2500, "ski_tab"); mark("ski_tab"); await hold(2);
  await scrollToEl("#skViews", 120, 12); await rectMark("sled_btn", viewBtn("sled"));
  await ptap(viewBtn("sled"), 6000, "sled"); mark("sled_pressed");
  { const t0 = T(); let ok = false; for (let i = 0; i < 24 && !(ok = (await jsq("1", null)) === 1); i++) await sleep(5000); log(`page answered after the Snowmobile tap: ${ok} in ${Math.round((T() - t0) / 1000)} s`); }
  await hold(3);
  await ptap("#tabbar [data-nav=map]", 6000, "map_tab"); mark("sled_on"); await hold(6);
  // 3. PARK: the club's staging pin and its card (where to park, the booth).
  await move("to_club", { v: "CLUBV", lat: CLUB[0], lon: CLUB[1], zoom: 14.2, bearing: -10 }, 24); await hold(3, 500);
  for (let i = 0; i < 24 && (await jsq("1", null)) !== 1; i++) await sleep(5000);
  await centerTap("club"); log("club tap: " + (await tapClub()));
  await sleep(4000); await snap(); mark("club_card"); await hold(8);
  await rectMark("park", "#sb-pmsc .sb-area");
  log("club card: " + (await TEXT("#sb-pmsc")));
  // 4. PAY: the pass prices and buy links (alex 2026-12-14: Brandywine only, no other areas).
  await scrollToEl("#sb-pmsc .sb-buy", 260, 20); mark("pay"); await hold(8); await rectMark("buy", "#sb-pmsc .sb-buy");
  // 5. RIDE: the grooming report.
  await scrollToEl("#sb-pmsc .sb-z", 160, 20); mark("groom"); await hold(8); await rectMark("groom", "#sb-pmsc .sb-z");
  await closeAll("club"); await click("#tabbar [data-nav=map]"); await sleep(2500); await snap();
  if (PART === "start") { mark("to_roads"); mark("END"); log("done, frames " + fi); process.exit(0); }
  // 6. Sled trails with the forest roads under them.
  // alex 2026-12-14: look up the trail toward the alpine (the riders here are mountain riders going to the alpine).
  await move("to_roads", ROADS, 30); await hold(8, 500); mark("roads");
  await zonePark();
  await camShot();
  // 10. Avalanche Canada's forecast in the Ski tab.
  await ptap("#tabbar [data-nav=ski]", 3000, "ski_tab2"); await scrollToEl("#avCard", 110, 16); mark("avy"); await hold(12);
  log("avy: " + (await TEXT("#avCard")));
  await alpEnd();
  mark("END"); log("done, frames " + fi);
  process.exit(0);
})().catch((e) => { log("stopped: " + (e.stack || e)); process.exit(0); });
