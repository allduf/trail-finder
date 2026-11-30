// Film walk (branch only, never for main): the Hunting tutorial, filmed in the iOS simulator as stop-motion
// screenshots. Server and page bridge from scripts/side-by-side/run.mjs.
// Everything lands in out/film (artifacts film-ui, film-fly1, film-fly2).
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { writeFileSync, mkdirSync, appendFileSync } from "node:fs";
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
  if (/^data\//.test(path)) {
    try {
      const r = await fetch(LIVE + path + (u.search || ""));
      if (r.ok) { res.writeHead(200, { "content-type": r.headers.get("content-type") || "application/octet-stream" }).end(Buffer.from(await r.arrayBuffer())); return; }
    } catch {}
  }
  try {
    const rel = relative(root, file);
    if (!file.startsWith(root) || /^(\.git|\.github|scripts|supabase|ios-app|android-app|out|node_modules)(\/|$)/.test(rel)) throw new Error("not served");
    let data = await readFile(file);
    if (extname(file) === ".html") data = Buffer.from(String(data).replace(/<head([^>]*)>/i, `<head$1><script src="/__sbs.js"></script><script>(() => { const at = { coords: { latitude: 49.7016, longitude: -123.1558, accuracy: 10, altitude: 10, heading: null, speed: null, altitudeAccuracy: null }, timestamp: Date.now() }; const g = navigator.geolocation; if (g) { g.getCurrentPosition = (ok) => setTimeout(() => ok({ ...at, timestamp: Date.now() }), 50); g.watchPosition = (ok) => { setTimeout(() => ok({ ...at, timestamp: Date.now() }), 50); return 1; }; g.clearWatch = () => {}; } })();</script>`));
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
  const { chromium } = await import("playwright");
  const b = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
  const ctx = await b.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: Number(process.env.DSF || 1), isMobile: true, hasTouch: true, timezoneId: "America/Vancouver", serviceWorkers: "block", geolocation: { latitude: 49.7016, longitude: -123.1558 }, permissions: ["geolocation"] });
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
const L = { marks: {}, taps: [], rects: {}, drags: [] };
let fi = 0;
const saveL = () => writeFileSync(join(OUT, "avy-log.json"), JSON.stringify(L, null, 1));
const snap = async () => { const f = join(FD, String(fi).padStart(5, "0") + ".png"); fi++; if (web) await phone.shot(f); else tryp(`xcrun simctl io booted screenshot --type=png "${f}"`, 30000); saveL(); };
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
async function ntap(name, o, wait = 2500) { L.taps.push({ f: fi, x: null, y: null, name, native: true }); snap(); log(`film ${name}: ${await film(o)}`); await sleep(wait); snap(); }
const scroller = `(() => { let s = document.getElementById("avCard"); while (s && !(s.scrollHeight > s.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(s).overflowY))) s = s.parentElement; window.__sc = s; return s ? s.scrollTop : null; })()`;
async function scrollBy(dy, k) {
  const y0 = await jsq(scroller, null); if (y0 == null) { log("no scroller"); return; }
  for (let i = 1; i <= k; i++) { await jsq(`(window.__sc.scrollTop = ${Math.round(y0 + dy * ease(i / k))}, 1)`); await sleep(150); await snap(); }
}
// The one map (alex's phone: the native map under the page) tipped up into 3D: each move keeps it tipped ("tilt").
const cam3 = (c) => jsq(`Capacitor.Plugins.TrailMap.layer({ key: "under", data: ${JSON.stringify(JSON.stringify({ tilt: true, cam: c }))} }).then(() => true, (e) => String(e))`, "no answer");
let camFn = cam;
async function camSeq(name, n, at, settle = SET, from = 0, to = n) {
  mark(name);
  await camFn(at(from / (n - 1))); await sleep(5000);
  const t0 = T();
  for (let i = from; i < to; i++) { await camFn(at(i / (n - 1))); await sleep(settle); await snap(); }
  log(`${name}: ${n} frames in ${Math.round((T() - t0) / 1000)} s`);
}


// ---------- the Adventure moto tutorial: the 3D fly-over (the rest is filmed at phone size on the website) ----------
// "You" are on Crown land in the hills north-east of Merritt, BC (MU 3-19, Nicola): open Douglas-fir timber.
const ME = (process.env.ME || "49.7016,-123.1558").split(",").map(Number);
const SPOT = (process.env.SPOT || "50.20,-120.62").split(",").map(Number);
async function scrollTo(sel, k = 24, off = 0) {
  const r = await jsq(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; let s = e.parentElement;
    while (s && !(s.scrollHeight > s.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(s).overflowY))) s = s.parentElement;
    if (!s) return null; window.__sc = s; const a = e.getBoundingClientRect(), b = s.getBoundingClientRect();
    return { y0: s.scrollTop, dy: Math.round(a.top - b.top - ${off}), max: s.scrollHeight - s.clientHeight }; })()`, null);
  if (!r) { log("no scroll for " + sel); return; }
  const to = Math.max(0, Math.min(r.max, r.y0 + r.dy)), dy = to - r.y0;
  log(`scroll ${sel}: ${r.y0} -> ${to}`);
  if (Math.abs(dy) < 8) return;
  for (let i = 1; i <= k; i++) { await jsq(`(window.__sc.scrollTop = ${Math.round(r.y0 + dy * ease(i / k))}, 1)`); await sleep(160); await snap(); }
}
const hold = async (n, ms = 700) => { for (let i = 0; i < n; i++) { await sleep(ms); await snap(); } };
// A page element tagged so ptap can find it: the first visible one whose text starts with `t`.
const tag = (sel, t, id) => jsq(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.getClientRects().length && x.innerText.trim().startsWith(${JSON.stringify(t)})); if (!e) return false; e.id = ${JSON.stringify(id)}; return true; })()`, false);
const tapMap = async (lat, lon, name) => {
  const pt = await jsq(`(() => { const m = window.tfLeaflet, p = m.latLngToContainerPoint([${lat}, ${lon}]), r = m.getContainer().getBoundingClientRect(); return { x: r.left + p.x, y: r.top + p.y }; })()`, null);
  L.taps.push({ f: fi, x: pt && pt.x, y: pt && pt.y, name }); await snap();
  log(`map tap ${name}: ` + (await jsq(`(window.tfLeaflet.fire("click", { latlng: L.latLng(${lat}, ${lon}), containerPoint: window.tfLeaflet.latLngToContainerPoint([${lat}, ${lon}]) }), 1)`, "no")));
};
const moveTo = async (lat, lon, z, n = 30) => {
  const c0 = await jsq(`(() => { const c = window.tfLeaflet.getCenter(); return [c.lat, c.lng, window.tfLeaflet.getZoom()]; })()`, null);
  for (let i = 1; i <= n; i++) {
    const u = ease(i / n);
    await jsq(`window.tfLeaflet.setView([${c0[0] + (lat - c0[0]) * u}, ${c0[1] + (lon - c0[1]) * u}], ${(c0[2] + (z - c0[2]) * u).toFixed(3)}, { animate: false })`);
    await sleep(i === n ? 8000 : 1300); await snap();
  }
};
const sheet = () => jsq(`(() => { const h = document.getElementById("hub"); return { hub: !!h && !h.hidden, tab: (document.querySelector("#tabbar .on, #tabbar [aria-current]") || {}).innerText || "" }; })()`, {});
(async () => {
  phone.launch();
  for (let i = 0; i < 4 && !(await pageUp(i ? 60000 : 120000)); i++) { phone.kill(); await sleep(2000); phone.launch(); }
  await sleep(3000);
  await jsq(`(() => { localStorage.setItem("tf-admin", "1"); localStorage.setItem("tf:welcomed", "true"); localStorage.setItem("tf:todayAuto", "false"); localStorage.setItem("tf:tipSeen", "true"); localStorage.setItem("tf:lang", "en"); localStorage.setItem("tf:sport", JSON.stringify("moto")); location.reload(); })()`);
  await sleep(4000); await pageUp();
  await jsq(`(() => { const b = document.querySelector("dialog.tf-terms [data-terms=ok]"); if (b) b.click(); })()`);
  await closeAll("start");
  const sp = await jsq(`(document.getElementById("sport") || {}).value`, "");
  if (sp !== "moto") { await click("#sportMapBtn"); await sleep(800); await click("#sportMenu [data-sport=moto]"); await sleep(8000); await closeAll("moto"); }
  log("sport: " + (await jsq(`(document.getElementById("sport") || {}).value`, "")) + ", base: " + (await jsq(`(document.getElementById("basemap") || {}).value`, "")));
  await jsq(`(() => { const s = document.createElement("style"); s.textContent = "*, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; scroll-behavior: auto !important; }"; document.head.append(s); return 1; })()`);

  const PART = process.env.PART || "ui";
  if (PART === "fly") {
    // The hook: native 3D over the hills by Merritt, satellite with the hunting zones, the map alone (page buttons hidden).
    const F = (process.env.FLY || "49.735,-123.08").split(",").map(Number);
    await jsq(`window.tfLeaflet.setView([${F[0]}, ${F[1]}], 12, { animate: false })`); await sleep(5000);
    await click("#btn3d"); await sleep(2500);
    if (await agree()) { await sleep(1500); if (!(await jsq(`window.tfNative && window.tfNative.isOpen()`, false))) await click("#btn3d"); }
    await sleep(12000);
    log("native open: " + (await jsq(`!!(window.tfNative && window.tfNative.isOpen())`, false)) + ", web 3D: " + (await jsq(`!!document.querySelector("#map.is3d")`, false)));
    await jsq(`(() => { const s = document.createElement("style"); s.id = "__clean"; s.textContent = "body > *:not(#map) { visibility: hidden !important; } #map .leaflet-control-container { visibility: hidden !important; }"; document.head.append(s); return 1; })()`);
    const NF = Number(process.env.NF || 240), Z = Number(process.env.FZ || 12.6);
    await cam({ lat: F[0], lon: F[1], zoom: Z, bearing: 200 }); await sleep(15000);
    await camSeq("fly", NF, (u) => ({ lat: F[0], lon: F[1], zoom: Z + 0.4 * ease(u), bearing: 200 + 60 * ease(u) }), Number(process.env.FSET || 1100), Number(process.env.FROM || 0), Number(process.env.TO || NF));
    mark("END"); log("done, frames " + fi); process.exit(0);
  }

  if (PART === "route") {
    // An ADV route (Hurley FSR) opened from ADV routes, then native 3D flying along it, the map alone.
    const P = [[50.3224, -122.80295], [50.32215, -122.80564], [50.32243, -122.80774], [50.32485, -122.80833], [50.32603, -122.81064], [50.32763, -122.81217], [50.33766, -122.81209], [50.3388, -122.81908], [50.34394, -122.82059], [50.34564, -122.82178], [50.34763, -122.82893], [50.35014, -122.83178], [50.35179, -122.83278], [50.35225, -122.83432], [50.352, -122.8375], [50.35266, -122.83982], [50.35921, -122.84454], [50.35998, -122.8457], [50.36104, -122.84925], [50.36793, -122.85491], [50.3789, -122.87096], [50.38008, -122.87139], [50.3819, -122.87104], [50.38411, -122.87235], [50.38726, -122.87287], [50.38955, -122.87672], [50.39144, -122.87801], [50.39353, -122.88137], [50.39554, -122.8822], [50.3989, -122.88541], [50.40303, -122.88631], [50.40611, -122.88826], [50.40873, -122.89468], [50.41368, -122.89792], [50.41518, -122.90036], [50.41918, -122.90274], [50.42206, -122.90522], [50.42382, -122.9053], [50.4277, -122.9076], [50.43156, -122.90745], [50.43422, -122.90873], [50.43759, -122.90933], [50.44494, -122.91459], [50.44581, -122.91572], [50.4469, -122.92023], [50.44899, -122.92281], [50.45123, -122.92681], [50.45903, -122.93058], [50.46573, -122.93816], [50.48867, -122.96023], [50.48899, -122.96116], [50.48903, -122.96785], [50.48975, -122.97081], [50.49679, -122.96655], [50.49815, -122.96665], [50.50023, -122.96783], [50.50284, -122.96767], [50.5031, -122.96852], [50.50285, -122.97397], [50.50321, -122.97557], [50.50558, -122.98152], [50.50944, -122.98377], [50.50972, -122.98704], [50.51102, -122.98979], [50.51197, -122.99499], [50.51303, -122.99682], [50.51398, -123.00119], [50.5175, -123.00976], [50.51704, -123.01495], [50.51757, -123.01913], [50.51686, -123.02113], [50.5166, -123.02691], [50.51717, -123.03095], [50.51885, -123.03644], [50.5226, -123.04043], [50.5244, -123.04113], [50.53003, -123.0462], [50.53318, -123.05049], [50.53541, -123.05771], [50.53526, -123.05341], [50.53555, -123.05262], [50.53724, -123.06207], [50.53758, -123.06206], [50.53789, -123.05924], [50.53829, -123.05858], [50.53973, -123.06396], [50.54352, -123.0716], [50.5451, -123.07959], [50.54758, -123.08651], [50.54776, -123.08503], [50.54717, -123.08082], [50.54622, -123.07741], [50.5467, -123.0728], [50.54581, -123.06708], [50.54527, -123.05764], [50.54441, -123.05152], [50.54365, -123.0495], [50.54384, -123.04464], [50.54502, -123.04077], [50.54637, -123.03952], [50.5469, -123.03752], [50.55085, -123.03103], [50.556, -123.02695], [50.5583, -123.0283], [50.55924, -123.02793], [50.55966, -123.02525], [50.55837, -123.02243], [50.55664, -123.02152], [50.55665, -123.02101], [50.55954, -123.02012], [50.57055, -123.01998], [50.5739, -123.01854], [50.5811, -123.01799], [50.58485, -123.0167], [50.5884, -123.01805], [50.59169, -123.0174], [50.59277, -123.01665], [50.59398, -123.01684], [50.60104, -123.02052], [50.60203, -123.02262], [50.60314, -123.02303], [50.60568, -123.02666], [50.60807, -123.02832], [50.61162, -123.03199], [50.61573, -123.03748], [50.6212, -123.03804], [50.62802, -123.04125], [50.63573, -123.04085], [50.63878, -123.04297], [50.6409, -123.04269], [50.643, -123.03851], [50.64633, -123.03594], [50.64752, -123.03317], [50.65181, -123.02967], [50.65437, -123.02462], [50.65484, -123.02191], [50.65757, -123.01933], [50.66048, -123.01373], [50.6633, -123.01075], [50.6686, -122.99432], [50.67141, -122.98961], [50.6723, -122.98538], [50.67613, -122.98133], [50.67836, -122.98013], [50.67972, -122.97678], [50.68441, -122.97111], [50.68667, -122.96899], [50.69157, -122.96694], [50.69784, -122.96552], [50.70276, -122.96173], [50.70389, -122.9614], [50.70458, -122.96029], [50.70681, -122.95928], [50.71231, -122.95354], [50.71392, -122.94991], [50.71515, -122.94854], [50.71833, -122.94827], [50.72041, -122.947], [50.72162, -122.94798], [50.72255, -122.94783], [50.72391, -122.94657], [50.72521, -122.94432], [50.7273, -122.94338], [50.7292, -122.94099], [50.73115, -122.94202], [50.73269, -122.94202], [50.73548, -122.93842], [50.73956, -122.93496], [50.74699, -122.93287], [50.74784, -122.93129], [50.75643, -122.92276], [50.76432, -122.91993], [50.76778, -122.91561], [50.77115, -122.90958], [50.77147, -122.9067], [50.7727, -122.90323], [50.77866, -122.89306], [50.78501, -122.88677], [50.79041, -122.88317], [50.79734, -122.8762], [50.80035, -122.87451], [50.80269, -122.8707], [50.80427, -122.86688], [50.80469, -122.8636], [50.80717, -122.85965], [50.81029, -122.85918], [50.8128, -122.85742], [50.81795, -122.85188], [50.82043, -122.85024], [50.82243, -122.84731], [50.8241, -122.84664], [50.82627, -122.84699], [50.8279, -122.84867], [50.83091, -122.85023], [50.83212, -122.84943], [50.83275, -122.84816], [50.83396, -122.84827], [50.83566, -122.8504], [50.83737, -122.85082], [50.84018, -122.84933], [50.84136, -122.84664], [50.84291, -122.84943], [50.84481, -122.84837], [50.84777, -122.85099], [50.84958, -122.851], [50.85078, -122.85046], [50.85144, -122.84886], [50.85158, -122.84747], [50.85052, -122.8469], [50.84964, -122.84381], [50.85087, -122.84241], [50.85155, -122.83932], [50.85218, -122.83842]];
    const R = 6371000, rad = Math.PI / 180;
    const dist = (a, b) => { const x = (b[1] - a[1]) * rad * Math.cos((a[0] + b[0]) / 2 * rad), y = (b[0] - a[0]) * rad; return R * Math.hypot(x, y); };
    const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + dist(P[i - 1], P[i]));
    const at = (m) => { m = Math.max(0, Math.min(cum[cum.length - 1], m)); let i = 1; while (i < cum.length - 1 && cum[i] < m) i++; const u = (m - cum[i - 1]) / Math.max(1, cum[i] - cum[i - 1]); return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * u, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * u]; };
    const avg = (m, w) => { let a = 0, b = 0, n = 0; for (let k = -6; k <= 6; k++) { const q = at(m + (k * w) / 6); a += q[0]; b += q[1]; n++; } return [a / n, b / n]; };
    const brg = (a, b) => { const y = Math.sin((b[1] - a[1]) * rad) * Math.cos(b[0] * rad), x = Math.cos(a[0] * rad) * Math.sin(b[0] * rad) - Math.sin(a[0] * rad) * Math.cos(b[0] * rad) * Math.cos((b[1] - a[1]) * rad); return (Math.atan2(y, x) / rad + 360) % 360; };
    await click("#tabbar [data-nav=moto]"); await sleep(3000);
    await click("#motoPane [data-act=trips]"); await sleep(6000);
    log("trip: " + (await click("#mtTrips [data-trip=bc-hurley]"))); await sleep(5000);
    log("card: " + String(await jsq(`(document.getElementById("mtTrips") || {}).innerText`, "")).slice(0, 200));
    await click("#btn3d"); await sleep(2500);
    if (await agree()) { await sleep(1500); if (!(await jsq(`window.tfNative && window.tfNative.isOpen()`, false))) await click("#btn3d"); }
    await sleep(12000);
    log("native open: " + (await jsq(`!!(window.tfNative && window.tfNative.isOpen())`, false)));
    await jsq(`(() => { const s = document.createElement("style"); s.id = "__clean"; s.textContent = "body > *:not(#map) { visibility: hidden !important; } #map .leaflet-control-container { visibility: hidden !important; }"; document.head.append(s); return 1; })()`);
    const L0 = cum[cum.length - 1], A = L0 * Number(process.env.RFROM || 0.22), B = L0 * Number(process.env.RTO || 0.62), NF = Number(process.env.NF || 300), Z = Number(process.env.FZ || 12.3);
    let prevB = null;
    const camAt = (u) => { const m = A + (B - A) * u, c = avg(m + 2500, 2500), b0 = brg(avg(m, 3000), avg(m + 6000, 3000)); let b = b0; if (prevB != null) { let d = ((b0 - prevB + 540) % 360) - 180; b = (prevB + d * 0.15 + 360) % 360; } prevB = b; return { lat: c[0], lon: c[1], zoom: Z, bearing: b }; };
    await cam(camAt(0)); await sleep(15000); prevB = null;
    await camSeq("route", NF, camAt, Number(process.env.FSET || 1100));
    mark("END"); log("done, frames " + fi); process.exit(0);
  }
  log("PART=fly only"); process.exit(0);
})();
