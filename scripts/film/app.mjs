// Film walk (branch only, never for main): the sport overview tutorials, filmed in the iOS simulator as stop-motion
// screenshots. Server and page bridge from scripts/side-by-side/run.mjs.
// Everything lands in out/film (artifacts film-ui, film-fly1, film-fly2).
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { writeFileSync, mkdirSync, appendFileSync } from "node:fs";
import { join, extname, normalize, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";
const ME0 = (process.env.ME || "49.7581,-123.1585").split(",").map(Number);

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
    if (extname(file) === ".html") data = Buffer.from(String(data).replace(/<head([^>]*)>/i, `<head$1><script src="/__sbs.js"></script><script>(() => { const at = { coords: { latitude: ${ME0[0]}, longitude: ${ME0[1]}, accuracy: 10, altitude: 10, heading: null, speed: null, altitudeAccuracy: null }, timestamp: Date.now() }; const g = navigator.geolocation; if (g) { g.getCurrentPosition = (ok) => setTimeout(() => ok({ ...at, timestamp: Date.now() }), 50); const cbs = window.__geoCbs = []; window.__setMe = (lat, lon) => { at.coords = { ...at.coords, latitude: lat, longitude: lon }; cbs.forEach((f) => f({ ...at, timestamp: Date.now() })); return cbs.length; }; g.watchPosition = (ok) => { cbs.push(ok); setTimeout(() => ok({ ...at, timestamp: Date.now() }), 50); return cbs.length; }; g.clearWatch = (i) => { cbs[i - 1] = () => {}; }; } })();</script>`));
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
  const ctx = await b.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: Number(process.env.DSF || 1), isMobile: true, hasTouch: true, timezoneId: "America/Vancouver", serviceWorkers: "block", geolocation: { latitude: ME0[0], longitude: ME0[1] }, permissions: ["geolocation"] });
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


// ---------- shared helpers for the overview walks ----------
const ME = ME0;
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
const boxIn = (scope, t) => jsq(`(() => { let best = null; for (const s of document.querySelectorAll(${JSON.stringify(scope)})) for (const e of [s, ...s.querySelectorAll("*")]) {
    if (!e.getClientRects().length || getComputedStyle(e).visibility === "hidden") continue; const tx = (e.innerText || e.textContent || "").replace(/\\s+/g, " ");
    if (!tx.includes(${JSON.stringify(t)})) continue; const r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > innerHeight) continue;
    const a = r.width * r.height; if (!best || a < best.a) best = { a, x: r.left, y: r.top, w: r.width, h: r.height }; } return best; })()`, null);
const boxSel = (sel) => jsq(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.getClientRects().length); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`, null);
async function rings(tag, list) {
  for (const [k, scope, t] of list) {
    const r = t == null ? await boxSel(scope) : await boxIn(scope, t);
    if (r) L.rects[`${tag}.${k}`] = { f: fi, x: r.x, y: r.y, w: r.w, h: r.h }; else log(`no box ${tag}.${k}`);
  }
  saveL();
}
const text = (sel) => jsq(`((document.querySelector(${JSON.stringify(sel)}) || {}).innerText || "").slice(0, 900)`, "");
const tag = (sel, t, id) => jsq(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.getClientRects().length && x.innerText.trim().startsWith(${JSON.stringify(t)})); if (!e) return false; e.id = ${JSON.stringify(id)}; return true; })()`, false);
const lerp = (a, b, u) => ({ lat: a.lat + (b.lat - a.lat) * u, lon: a.lon + (b.lon - a.lon) * u, zoom: a.zoom + (b.zoom - a.zoom) * u, bearing: a.bearing + (b.bearing - a.bearing) * u });
const sportNow = () => jsq(`(document.getElementById("sport") || {}).value`, "");
// Pick a sport the way a person does: the sport button on the map, then the sport in its menu.
async function pickSport(id, wait = 9000, tg = "menu_" + id) {
  await ptap("#sportMapBtn", 1500, "sportbtn"); await hold(1, 600);
  await rings(tg, [["list", "#sportMenu", null], ["it", `#sportMenu [data-sport=${id}]`, null]]);
  await ptap(`#sportMenu [data-sport=${id}]`, wait, "sport_" + id);
  if (await agree()) await sleep(1500);
  await closeAll("sport " + id);
  log(`sport ${id}: ${await sportNow()}, base ${await jsq(`(document.getElementById("basemap") || {}).value`, "")}, native ${await jsq(`!!(window.tfNative && window.tfNative.isOpen())`, false)}`);
}
const setBase = async (b) => { log("base " + b + ": " + (await jsq(`(() => { const s = document.getElementById("basemap"); if (!s) return "no select"; s.value = ${JSON.stringify(b)}; s.dispatchEvent(new Event("change", { bubbles: true })); return s.value; })()`, ""))); await sleep(4000); };
async function start(sport) {
  phone.launch();
  for (let i = 0; i < 4 && !(await pageUp(i ? 60000 : 120000)); i++) { phone.kill(); await sleep(2000); phone.launch(); }
  await sleep(3000);
  await jsq(`(() => { localStorage.setItem("tf-admin", "1"); localStorage.setItem("tf:welcomed", "true"); localStorage.setItem("tf:todayAuto", "false"); localStorage.setItem("tf:tipSeen", "true"); localStorage.setItem("tf:lang", "en"); localStorage.setItem("tf:sport", JSON.stringify(${JSON.stringify(sport)})); location.reload(); })()`);
  await sleep(4000); await pageUp();
  await jsq(`(() => { const b = document.querySelector("dialog.tf-terms [data-terms=ok]"); if (b) b.click(); })()`);
  await closeAll("start");
  if ((await sportNow()) !== sport) { await click("#sportMapBtn"); await sleep(800); await click(`#sportMenu [data-sport=${sport}]`); await sleep(8000); await closeAll(sport); }
  await jsq(`(() => { const s = document.createElement("style"); s.textContent = "*, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; scroll-behavior: auto !important; }"; document.head.append(s); return 1; })()`);
  camFn = cam3;
  log("sport: " + (await sportNow()));
}
const clean = (on) => jsq(on ? `(() => { const s = document.createElement("style"); s.id = "__clean"; s.textContent = "body > *:not(#map) { visibility: hidden !important; } #map .leaflet-control-container { visibility: hidden !important; }"; document.head.append(s); return 1; })()` : `(() => { document.getElementById("__clean")?.remove(); return 1; })()`);
async function nativeOpen(c) {
  if (web) return;
  log("one map view: " + (await jsq(`window.tfNative && window.tfNative.view ? window.tfNative.view({ lat: ${c.lat}, lon: ${c.lon}, zoom: ${c.zoom} }) : "no view"`, "no answer")));
  await sleep(3000); if (await agree()) await sleep(1500);
  await sleep(6000);
  log("native open: " + (await jsq(`!!(window.tfNative && window.tfNative.isOpen())`, false)));
}
const dump = async (n, sel) => log(`${n}: ` + (await text(sel)));
const WALK = process.env.WALK || "app";
const P = (s) => { const [lat, lon] = s.split(",").map(Number); return { lat, lon }; };


// A hook fly-over (map alone), then the map with you on it.
async function hook(c0, c1, n = 60) {
  if (web) { await jsq(`window.tfLeaflet.setView([${c1.lat}, ${c1.lon}], ${Math.round(c1.zoom)}, { animate: false })`); await sleep(8000); await snap(); mark("hook"); await snap(); }
  else {
  await cam3(c0); await sleep(12000);
  await clean(true); await sleep(2500);
  await camSeq("hook", Number(process.env.NH || n), (u) => lerp(c0, c1, ease(u)), 1000);
  await clean(false); await sleep(3000); }
  await snap(); mark("map");
  const me = await jsq(`(() => { const m = window.tfLeaflet, p = m.latLngToContainerPoint([${ME[0]}, ${ME[1]}]), r = m.getContainer().getBoundingClientRect(); return { x: r.left + p.x, y: r.top + p.y }; })()`, null);
  if (me) L.rects["map.me"] = { f: fi, x: me.x - 30, y: me.y - 30, w: 60, h: 60 };
  await rings("map", [["sport", "#sportMapBtn", null], ["layers", "#layersBtn", null], ["tabs", "#tabbar", null]]);
  await hold(6, 900);
}
const mapTap = async (lat, lon, name) => {
  const pt = await jsq(`(() => { const m = window.tfLeaflet, p = m.latLngToContainerPoint([${lat}, ${lon}]), r = m.getContainer().getBoundingClientRect(); return { x: r.left + p.x, y: r.top + p.y }; })()`, null);
  L.taps.push({ f: fi, x: pt && pt.x, y: pt && pt.y, name }); await snap();
  log(`map tap ${name}: ` + (await jsq(`(window.tfLeaflet.fire("click", { latlng: L.latLng(${lat}, ${lon}), containerPoint: window.tfLeaflet.latLngToContainerPoint([${lat}, ${lon}]) }), 1)`, "no")));
};
async function layersPeek(tag, list, n = 6) {
  await ptap("#layersBtn", 2500, "layers"); await hold(1, 700);
  await rings(tag, list); await hold(n, 900); mark(tag);
  log(tag + ": " + (await text("#layersMenu")).slice(0, 600));
  await ptap("#lmClose", 2000, "lmclose"); await hold(1, 700);
}

// ---------- WALK=mtb: Squamish, Satellite (alex 2026-11-30: satellite for every MTB video) ----------
async function walkMtb() {
  await start("mtb"); await setBase("sat");
  const C0 = { ...P("49.700,-123.130"), zoom: 12.0, bearing: 0 }, CD = { ...P("49.7355,-123.0745"), zoom: 14.3, bearing: 35 };
  await nativeOpen(C0); await setBase("sat");
  log("native base: " + (await jsq(`Capacitor.Plugins.TrailMap.layer({ key: "base", data: "sat" }).then(() => true, (e) => String(e))`, "no answer")));
  await hook(C0, CD);
  // Trails: today, the quick finds, Where to ride today, On the map.
  await ptap("#tabbar [data-nav=new]", 3000, "trailstab"); await hold(3, 900);
  await rings("trails", [["today", "#mtbNow", null], ["loam", "#mtbNow", "Loam here"], ["frozen", "#mtbNow", "frozen"],
    ["new", "#hub .hub-tile", "New trails"], ["near", "#hub .hub-tile", "Near me"], ["prime", "#hub .hub-tile", "Prime loam"]]);
  await hold(8, 900); mark("trails");
  await dump("trails", "#hub");
  await scrollTo("#hub .hub-card", 16, 60); await hold(1);
  await rings("find", [["today", "#hub .hub-card", "Where to ride today"], ["parks", "#hub button", "Bike parks"], ["closures", "#hub button", "Closures and warnings"], ["heads", "#hub button", "Trailheads, parking"], ["roads", "#hub button", "Forest roads"]]);
  await hold(8, 900); mark("find");
  // Where to ride today: new to you and likely prime, each riding area with its loops.
  await tag("#hub .hub-card", "Where to ride today", "__wrt"); await ptap("#__wrt", 3000, "wrt");
  for (let i = 0; i < 30 && (!/RIDING AREAS|Riding areas/.test(await text("dialog.today")) || /Checking the loam/.test(await text("dialog.today"))); i++) await sleep(2000);
  await hold(2, 900);
  await rings("wrt", [["go", "dialog.today", "GO RIDE"], ["areas", "dialog.today", "RIDING AREAS"], ["loops", "dialog.today button", "Loops"]]);
  await hold(8, 1000); mark("wrt");
  await dump("wrt", "dialog.today");
  await closeAll("wrt");
  // A trail on the map: Ditch Pig, Diamond Head.
  await ptap("#tabbar [data-nav=map]", 3000, "maptab"); await hold(2, 900);
  const DP = [49.73994, -123.05972];
  await jsq(`window.tfLeaflet.setView([${DP[0]}, ${DP[1]}], 15.5, { animate: false })`); await sleep(9000); await hold(3, 900); mark("at_dp");
  await mapTap(DP[0], DP[1], "pick"); await sleep(4000); await snap();
  await hold(10, 1000); mark("card");
  await rings("card", [["name", "#detail h2, #detail .d-name", null], ["facts", "#detail .d-facts", null], ["loam", "#detail .d-facts button[data-to=wx]", null]]);
  await hold(4, 900); mark("card2");
  await dump("card", "#detail");
  await ptap("#detailBack", 3000, "back"); await closeAll("card");
  // Ride and Saved.
  await ptap("#tabbar [data-nav=map]", 2500, "maptab2"); await hold(2, 900); mark("tabs");
  for (let i = 0; i < 15 && !/Loam here/.test(await text("#peekToday")); i++) await sleep(2000);
  await hold(1, 700);
  await rings("tabs", [["loam", "#peekToday", "Loam here"], ["ride", "#tabbar [data-nav=ride]", null], ["saved", "#tabbar [data-nav=saved]", null]]); await hold(9, 900);
  await dump("peek", "#peekToday");
  mark("END");
}

// ---------- WALK=ski: Whistler, Winter map, today's real Avalanche Canada forecast ----------
async function walkSki() {
  await start("ski");
  const C0 = { ...P("50.135,-122.990"), zoom: 11.6, bearing: 0 }, CD = { ...P("50.075,-122.880"), zoom: 12.9, bearing: 40 };
  await nativeOpen(C0);
  await hook(C0, CD, 70);
  await ptap("#tabbar [data-nav=ski]", 3000, "skitab"); await hold(3, 900);
  for (let i = 0; i < 15 && !/Alpine/.test(await text("#skNow")); i++) await sleep(2000);
  await rings("ski", [["now", "#skNow", null], ["views", "#skViews", null], ["plan", "#skPlanBtn", null], ["trip", "#skTripBtn", null]]);
  await hold(10, 900); mark("ski");
  await dump("now", "#skNow");
  await scrollTo("#skExplore", 18, 20); await hold(1);
  await rings("explore", [["box", "#skExplore", null], ["slack", "#skExplore", "Slackcountry"], ["back", "#skExplore", "Backcountry areas"], ["heli", "#skExplore", "Heli"]]);
  await hold(6, 900); mark("explore");
  await scrollTo("#avCard", 20, 10); await hold(1);
  await rings("avy", [["card", "#avCard", null], ["more", "#avMore", null]]); await hold(8, 1000); mark("avy");
  await dump("avy", "#avCard");
  await closeAll("ski");
  await ptap("#tabbar [data-nav=map]", 2500, "maptab"); await hold(2, 900);
  await layersPeek("layers", [["snow", "#layersMenu label, #layersMenu button", "Snow"], ["slope", "#layersMenu label, #layersMenu button", "Slope angle"], ["tour", "#layersMenu label, #layersMenu button", "Ski touring"], ["huts", "#layersMenu label, #layersMenu button", "Huts and cabins"], ["avy", "#layersMenu label, #layersMenu button", "Avalanche risk"]], 10);
  mark("tabs");
  await rings("tabs", [["rec", "#tabbar [data-nav=ride]", null], ["saved", "#tabbar [data-nav=saved]", null]]); await hold(8, 900);
  mark("END");
}

// ---------- WALK=hike: Squamish, the Stawamus Chief ----------
async function walkHike() {
  await start("hike");
  const C0 = { ...P("49.660,-123.165"), zoom: 12.2, bearing: 0 }, CD = { ...P("49.678,-123.145"), zoom: 14.2, bearing: 45 };
  await nativeOpen(C0);
  await hook(C0, CD);
  await ptap("#tabbar [data-nav=hike]", 3000, "hiketab"); await hold(3, 900);
  await rings("hike", [["now", "#hkNow", null], ["snow", "#hkNow", "snow above"], ["tabs", "#hikePane", "Snow line"]]);
  await hold(8, 900); mark("hike");
  await dump("hike", "#hikePane");
  await scrollTo("#hkListCard", 18, 10); await hold(1);
  await rings("list", [["card", "#hkListCard", null], ["grades", "#hkGrades", null]]); await hold(8, 900); mark("list");
  await tag("#hkList [data-hike]", "Sea to Summit", "__sts"); await ptap("#__sts", 4000, "sts");
  for (let i = 0; i < 15 && /loading/i.test(await text("#hkHike")); i++) await sleep(2000);
  await sleep(3000); await snap(); await hold(2, 900);
  await rings("card", [["top", "#hkHike", "Sea to Summit"], ["from", "#hkHike", "From 39 m"], ["snow", "#hkHike", "snow at the top"], ["start", "#hkHike", "Start at"]]);
  await hold(10, 1000); mark("card");
  await dump("card", "#hkHike");
  await scrollTo("#hkHike [data-hk=start]", 18, 160); await hold(1);
  await rings("card2", [["along", "#hkHike", "ALONG THE WAY"], ["closures", "#hkHike", "CLOSURES AND WARNINGS"], ["start", "#hkHike [data-hk=start]", null]]); await hold(8, 1000); mark("card2");
  await closeAll("hike");
  await ptap("#tabbar [data-nav=map]", 2500, "maptab"); await hold(2, 900);
  await layersPeek("layers", [["heads", "#layersMenu label, #layersMenu button", "Trailheads"], ["huts", "#layersMenu label, #layersMenu button", "Huts"], ["water", "#layersMenu label, #layersMenu button", "Drinking water"], ["views", "#layersMenu label, #layersMenu button", "Viewpoints"]], 10);
  mark("END");
}

// ---------- WALK=hunt: the upper Squamish valley, Satellite (v2, alex 2026-12-01) ----------
// Away from any no-hunting area (nearest: a motor vehicle closure line ~4 km off). The opening fly-over comes down to you
// while you walk, the scent cone following the blue dot; then each map view (Rules, Scouting, On the hunt) is tapped and
// shown on the map with its key.
async function walkHunt() {
  const W0 = (process.env.WALK0 || "49.9790,-123.3315").split(",").map(Number);
  const NF = Number(process.env.NFLY || 50), NW = Number(process.env.NWALK || 20), STEP = Number(process.env.STEP || 8.6);
  const k = Math.cos(W0[0] * Math.PI / 180);
  const mv = (p, m, deg) => [p[0] + (m * Math.cos(deg * Math.PI / 180)) / 111320, p[1] + (m * Math.sin(deg * Math.PI / 180)) / (111320 * k)];
  // East for the fly-over, then north (both inside one 0.01 degree weather cell: the wind stays the same).
  const path = []; let q = W0;
  for (let i = 0; i < NF; i++) { path.push(q); q = mv(q, STEP, 90); }
  for (let i = 0; i <= NW; i++) { path.push(q); q = mv(q, STEP, 0); }
  const loc = async (p) => { if (!web) tryp(`xcrun simctl location booted set ${p[0].toFixed(6)},${p[1].toFixed(6)}`); return jsq(`window.__setMe ? window.__setMe(${p[0]}, ${p[1]}) : -1`, -2); };
  if (!web) tryp(`xcrun simctl location booted set ${path[0][0]},${path[0][1]}`);
  await start("hunt");
  await jsq(`(() => { localStorage.removeItem("huntLayers2"); return 1; })()`);
  const far0 = { lat: W0[0] - 0.035, lon: W0[1] - 0.004, zoom: 11.6, bearing: 0 };
  await nativeOpen(far0);
  await cam3(far0); await sleep(12000);
  // The wind (for framing: the tipped one map keeps north up, so the cone's way decides where the camera sits).
  const mini = () => jsq(`(() => { if (window.tfSnapTo) window.tfSnapTo("mini"); return 1; })()`).then(() => sleep(1200));
  const coneNow = () => jsq(`(() => { const c = Object.values(window.tfLeaflet._layers).find((l) => l instanceof L.Polygon && l.options.color === "#d9480f"); return c ? JSON.stringify(c.getLatLngs()[0][0]) : "none"; })()`, "?");
  const spotNow = () => jsq(`window.tfHunt && window.tfHunt.trip && window.tfHunt.trip.spot ? JSON.stringify(window.tfHunt.trip.spot()) : JSON.stringify(window.tfYouNow ? window.tfYouNow() : null)`, "");
  log("watchers: " + (await loc(path[0]))); await sleep(4000);
  // The scent cone needs the weather: until it's drawn, nudge your location a step so the spot asks again.
  for (let i = 0; i < 24 && (await coneNow()) === "none"; i++) { await sleep(5000); if (i % 4 === 3) { await loc(mv(path[0], 9, 0)); await sleep(1500); await loc(path[0]); } }
  log("conditions: " + (await text("#hnWx")).slice(0, 200));
  // Which way the cone points (for framing: the tipped one map keeps north up).
  const cb = await jsq(`(() => { const c = Object.values(window.tfLeaflet._layers).find((l) => l instanceof L.Polygon && l.options.color === "#d9480f"); if (!c) return null; const p = c.getLatLngs()[0]; let a = 0, o = 0; for (const q of p) { a += q.lat; o += q.lng; } a /= p.length; o /= p.length; return { a, o, lat: p[0].lat, lon: p[0].lng }; })()`, null);
  const wTo = cb ? (Math.atan2((cb.o - cb.lon) * k, cb.a - cb.lat) * 180 / Math.PI + 360) % 360 : 135;
  // Closer than ~14.3 the ridge south of the valley floor hides the dot (take 3): the camera looks at you, a little
  // toward the cone, from there.
  const ZN = Number(process.env.ZN || 14.1), TOW = Number(process.env.TOW || 120);
  const near = (p) => { const c = mv(p, TOW, wTo); return { lat: c[0], lon: c[1], zoom: ZN, bearing: 0 }; };
  const farOf = (p) => { const c = mv(p, 2500, 180); return { lat: c[0], lon: c[1], zoom: 11.8, bearing: 0 }; };
  log(`wind to ${wTo}`);
  // 1. The fly-over: the map alone, down to you as you walk, the scent cone coming along.
  await clean(true); await cam3(farOf(path[0])); await sleep(6000);
  mark("hook");
  for (let i = 0; i < NF; i++) {
    await loc(path[i]); await cam3(lerp(farOf(path[i]), near(path[i]), ease(i / (NF - 1)))); await sleep(Number(process.env.FSET || 3200)); await snap();
    if (i % 10 === 0) log(`fly ${i}: you ${path[i].map((x) => x.toFixed(5))}, spot ${await spotNow()}, cone ${await coneNow()}`);
  }
  // 2. The map with its buttons: still walking north, the cone still on you.
  await clean(false); await mini(); await sleep(1500); await snap(); mark("map");
  for (let i = NF; i < path.length; i++) {
    await loc(path[i]); await cam3(near(path[i])); await sleep(SET + 500); await snap();
    if (i % 5 === 0) log(`walk ${i}: cone ${await coneNow()}`);
    if (i === NF + 8) await rings("map", [["sport", "#sportMapBtn", null], ["tabs", "#tabbar", null]]);
  }
  mark("walked"); await hold(3, 900);
  const ME1 = path[path.length - 1], CN = near(ME1);
  log("you at " + ME1.map((x) => x.toFixed(5)) + ", spot " + (await spotNow()));
  // 3. Hunt: Today, your spot, truck.
  await ptap("#tabbar [data-nav=hunt]", 3000, "hunttab"); await hold(3, 900);
  await rings("hunt", [["now", "#hnNow", null], ["pins", "#hnPins", null], ["spot", "#huntPane button", "My spot"], ["truck", "#huntPane button", "Truck"]]);
  await hold(8, 900); mark("hunt");
  await dump("hunt", "#huntPane");
  // 4. The three map views, each tapped and shown on the map with its key.
  const keyOpen = async (on) => { await jsq(`(() => { const b = document.querySelector(".hn-mapkey .hn-keybtn"), x = document.querySelector(".hn-mapkey .hn-keybox"); if (b && x && x.hidden === ${on}) b.click(); return 1; })()`); await sleep(1500); };
  const view = async (id, c, from, keys, n = 7) => {
    await ptap("#tabbar [data-nav=hunt]", 2500, "hunttab_" + id); await scrollTo("#hnLayers", 12, 20); await hold(1, 700);
    mark("v_" + id);
    await rings("vb_" + id, [["btn", `#huntPane [data-view=${id}]`, null]]);
    await ptap(`#huntPane [data-view=${id}]`, 1800, "view_" + id); await hold(1, 700);
    await ptap("#tabbar [data-nav=map]", 2500, "maptab_" + id); await mini();
    await camSeq("cam_" + id, 26, (u) => lerp(from, c, ease(u)), 1000); await sleep(4000); await hold(2, 900);
    mark("vm_" + id);
    if (keys.length) { await keyOpen(true); log(`key ${id}: ` + (await text(".hn-keybox")).slice(0, 400)); await rings("vk_" + id, keys); }
    await hold(n, 1000); mark("ve_" + id);
    if (keys.length) await keyOpen(false);
  };
  const CR = { ...P(process.env.CR || "49.915,-123.325"), zoom: Number(process.env.ZR || 11.5), bearing: 0 };
  log("spot after walk: " + (await spotNow()));
  const cs = mv(ME1, 900, 180), CS = { lat: cs[0], lon: cs[1], zoom: 13.0, bearing: 0 };
  const CH = { ...near(ME1), zoom: Number(process.env.ZH || 14.5) };
  await view("rules", CR, CN, [], 8);
  await view("scout", CS, CR, [["burns", ".hn-keybox", "Old burns"], ["cut", ".hn-keybox", "Cut blocks"], ["reach", ".hn-keybox", "Far from roads"]]);
  await view("hunt", CH, CS, [["cone", ".hn-keybox", "Scent cone"], ["rings", ".hn-keybox", "Range rings"]]);
  // 5. Conditions, alarms and offline maps.
  await ptap("#tabbar [data-nav=hunt]", 2500, "hunttab_c");
  await scrollTo("#hnCond", 18, 10); await hold(1);
  await hold(2, 900);
  await rings("cond", [["box", "#hnCond", null], ["wind", "#hnWindTxt, #hnWindBig", null], ["sky", "#hnSky", null]]); await hold(8, 1000); mark("cond");
  await dump("cond", "#hnCond");
  await scrollTo("#hnAlarms", 18, 40); await hold(1);
  await rings("tools", [["alarms", "#hnAlarms", null], ["off", "#hnOffBox", null]]); await hold(6, 900); mark("tools");
  mark("END");
}

// ---------- WALK=app: the whole app in 30-45 s ----------
async function walkApp() {
  const FROM = process.env.FROM || "";
  if (FROM) return walkAppFrom(FROM);
  await start("mtb");
  await setBase("sat");
  const H0 = { ...P("49.640,-123.175"), zoom: 11.2, bearing: 10 }, H1 = { ...P("49.715,-123.135"), zoom: 12.4, bearing: 25 };
  await nativeOpen(H0); await setBase("sat");
  log("native base: " + (await jsq(`Capacitor.Plugins.TrailMap.layer({ key: "base", data: "sat" }).then(() => true, (e) => String(e))`, "no answer")));
  await cam3(H0); await sleep(12000);
  // 1. The hook: up Howe Sound to Squamish, the map alone.
  await clean(true); await sleep(2500);
  await camSeq("hook", Number(process.env.NH || 60), (u) => lerp(H0, H1, ease(u)), 1000);
  await clean(false); await sleep(2500); await snap(); mark("map");
  await rings("map", [["sport", "#sportMapBtn", null], ["tabs", "#tabbar", null]]); await hold(3, 800);
  // 2. Each sport: pick it, then a short glide over a place for it.
  const SP = [
    ["mtb", { ...P("49.738,-123.085"), zoom: 13.9, bearing: 20 }],
    ["ski", { ...P("50.060,-122.905"), zoom: 12.6, bearing: 30 }],
    ["hike", { ...P("49.676,-123.150"), zoom: 13.9, bearing: 40 }],
    ["fish", { ...P("49.750,-123.165"), zoom: 13.9, bearing: 15 }],
    ["hunt", { ...P("49.930,-123.300"), zoom: 12.6, bearing: 20 }],
    ["moto", { ...P("49.880,-123.270"), zoom: 12.3, bearing: 30 }],
  ];
  await appSports(SP);
}
const SP_ALL = () => [
    ["mtb", { ...P("49.738,-123.085"), zoom: 13.9, bearing: 20 }],
    ["ski", { ...P("50.060,-122.905"), zoom: 12.6, bearing: 30 }],
    ["hike", { ...P("49.676,-123.150"), zoom: 13.9, bearing: 40 }],
    ["fish", { ...P("49.750,-123.165"), zoom: 13.9, bearing: 15 }],
    ["hunt", { ...P("49.930,-123.300"), zoom: 12.6, bearing: 20 }],
    ["moto", { ...P("49.880,-123.270"), zoom: 12.3, bearing: 30 }],
];
async function walkAppFrom(from) {
  const SP = SP_ALL(), i = SP.findIndex(([id]) => id === from), [pid, pc] = SP[i - 1];
  await start(pid);
  await nativeOpen(pc); await cam3({ ...pc, bearing: pc.bearing + 22, zoom: pc.zoom + 0.25 }); await sleep(14000);
  mark("start"); await hold(2, 800);
  await appSports(SP.slice(i));
}
async function appSports(SP) {
  const H1 = { ...P("49.715,-123.135"), zoom: 12.4, bearing: 25 };
  for (const [id, c] of SP) {
    mark("pre_" + id);
    if (id === "mtb") { await ptap("#sportMapBtn", 1500, "sportbtn"); await hold(1, 600); await rings("menu_mtb", [["list", "#sportMenu", null], ["it", "#sportMenu [data-sport=mtb]", null]]); await hold(3, 700); mark("menu"); await ptap("#sportMenu [data-sport=mtb]", 3000, "sport_mtb"); await closeAll("mtb"); }
    else await pickSport(id);
    if (id === "mtb") await setBase("sat");
    await cam3(c); await sleep(14000);
    const c1 = { ...c, bearing: c.bearing + 22, zoom: c.zoom + 0.25 };
    mark("in_" + id);
    await rings(id, [["sport", "#sportMapBtn", null], ["tab", `#tabbar [data-nav=${id === "mtb" ? "new" : id}]`, null]]);
    await camSeq("glide_" + id, Number(process.env.NG || 40), (u) => lerp(c, c1, ease(u)), 1000);
    mark("end_" + id);
    log(`${id} base: ${await jsq(`(document.getElementById("basemap") || {}).value`, "")}`);
  }
  // 3. In every sport: Record, Saved, maps for no signal.
  await pickSport("mtb", 9000, "menu_end"); await setBase("sat");
  await cam3(H1); await sleep(12000); await hold(2, 800); mark("every");
  await rings("every", [["record", "#tabbar [data-nav=ride]", null], ["saved", "#tabbar [data-nav=saved]", null]]); await hold(4, 800);
  await ptap("#tabbar [data-nav=saved]", 3000, "savedtab"); await hold(1, 700);
  await rings("saved", [["offline", "[data-hub=offline]", null]]); await hold(5, 900); mark("saved");
  await dump("saved", "#hub");
  mark("END");
}
(async () => {
  const W = { app: walkApp, mtb: walkMtb, ski: walkSki, hike: walkHike, hunt: walkHunt };
  await W[WALK]();
  log("done, frames " + fi);
  process.exit(0);
})().catch((e) => { log("stopped: " + (e.stack || e)); process.exit(0); });
