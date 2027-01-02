// Tough conditions on the phone apps (alex 2026-11-27: "can we test the app in all different situation ? like low
// data , off line"; the night before, alex's iPhone showed a black 3D map in Low Power Mode, which no test covered).
// Run by .github/workflows/conditions.yml on an iPhone simulator (PLATFORM=ios) and an Android simulator
// (PLATFORM=android), with the app's test build opening this runner's site (http://localhost:8080). The website's own
// conditions (weak signal, airplane mode mid-use, overnight avalanche...) are scripts/conditions-test.mjs; Low Power
// Mode and Battery Saver have their own test. Here, what only the phone itself can do:
//  - Dark mode (the phone's setting): the page readable, the native 3D map draws.
//  - Big text (the phone's text size at its biggest: iPhone Dynamic Type, Android font size 130% and 200%): every tab
//    of every sport fits, no sideways scrolling, the bottom bar's words fit.
//  - Background and back with native 3D open, and the phone's low memory warning: the app stays, the 3D map draws
//    again (never black).
//  - No signal: Android's airplane mode (the page still comes from this runner through adb), the 3D map and the Today
//    card; iPhone: the map servers don't answer (the Mac's firewall).
//  - Location off: My location says so.
//  - Turned sideways: the app stays upright (alex 2026-11-27).
//  - First open with no connection: the app's own "No connection" page, then the app opens by itself once the
//    connection is back.
//  - Saved map, no signal (alex 2026-12-28, "how we can make test more accurate?"; before it, alex's own finds at Niseko
//    in airplane mode, 2026-12-18 and 12-23): Whistler and Niseko saved in Offline maps, 3D too, the app closed, the
//    signal gone, the app opened again; both places draw, seen from above, past the saved edge and in 3D.
//    ONLY=saved runs just this one.
// Fails on a crash, a black 3D map, a page error, sideways scrolling or a check below. Screenshots in out/conditions-<platform>.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { readFileSync, writeFileSync, mkdirSync, appendFileSync } from "node:fs";
import { join, extname, normalize, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";
import { inflateSync } from "node:zlib";

const PLATFORM = process.env.PLATFORM === "ios" ? "ios" : "android";
const ios = PLATFORM === "ios";
const APP = "com.allduf.trailfinder";
const SPORTS = (process.env.SPORTS || "mtb,ski,hike,fish,hunt,moto").split(",").map((x) => x.trim()).filter(Boolean);
const NAMES = { mtb: "MTB", ski: "Skiing", hunt: "Hunting", fish: "Fishing", moto: "Adventure moto", hike: "Hiking" };
const OUT = join(process.cwd(), "out", `conditions-${PLATFORM}`);
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (c, t = 60000) => execSync(c, { encoding: "utf8", shell: "/bin/bash", stdio: ["ignore", "pipe", "pipe"], timeout: t, maxBuffer: 64 << 20 });
const tryp = (c, t) => { try { return sh(c, t); } catch { return ""; } };

// ---------- the site, with a page bridge (as scripts/side-by-side/run.mjs) ----------
const LIVE = "https://trailfinderapp.ca/";
const root = fileURLToPath(new URL("../../", import.meta.url));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png",
  ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".pbf": "application/x-protobuf", ".txt": "text/plain" };
let realSw = false;  // the page's own offline helper (sw.js) instead of none: Saved map, no signal
let cut = false;     // no signal for the page too: nothing of the site answers, only this test's own line (/__...)
let noLoc = false;   // the iPhone page's stand-in location answers "denied" (Location off)
const BRIDGE = `(() => {
  if (window.__tc) return; window.__tc = 1;
  // The iPhone simulator has no airplane mode: the Mac's connection is cut, and the page is told what a phone would say.
  if (__CUT__ && /iPhone|iPad/.test(navigator.userAgent)) Object.defineProperty(navigator, "onLine", { get: () => false, configurable: true });
  const pid = Math.random().toString(36).slice(2), f = window.fetch.bind(window);
  const post = (p, b) => f(p, { method: "POST", body: JSON.stringify(b), keepalive: true }).catch(() => {});
  addEventListener("error", (e) => { if (e.message) post("/__log", { msg: String(e.message).slice(0, 200) + " @" + String(e.filename || "").split("/").pop().split("?")[0] + ":" + e.lineno }); });
  addEventListener("unhandledrejection", (e) => post("/__log", { msg: "promise: " + String(e.reason && (e.reason.message || e.reason) || "").split("\\n")[0].slice(0, 200) }));
  window.alert = () => {}; window.confirm = () => true;
  // iPhone simulator only: WebKit asks "localhost would like to use your current location" on top of the app's own
  // permission (this test's site is localhost), and the page stops until it's answered: "sport is null" in Hunting,
  // 2026-12-05. The phone's location is given here instead (Whistler, as the simulator's own).
  if (/iPhone|iPad/.test(navigator.userAgent) && navigator.geolocation) {
    const at = () => ({ coords: { latitude: 50.1163, longitude: -122.9574, accuracy: 10, altitude: 670, altitudeAccuracy: 10, heading: null, speed: null }, timestamp: Date.now() });
    let n = 0;
    // Location turned off for the app ("Location off" below): answered as the phone does then.
    const off = __NOLOC__, no = (bad) => bad && setTimeout(() => bad({ code: 1, PERMISSION_DENIED: 1, message: "User denied Geolocation" }), 50);
    const g = { getCurrentPosition: (ok, bad) => (off ? no(bad) : setTimeout(() => ok(at()), 50)),
      watchPosition: (ok, bad) => { const id = ++n; if (off) no(bad); else setTimeout(() => ok(at()), 50); return id; }, clearWatch: () => {} };
    try { Object.defineProperty(navigator, "geolocation", { value: g, configurable: true }); } catch {}
  }
  (async () => {
    for (;;) {
      let c;
      // A page got ready out of sight (page-over.js: My rides while Saved shows) leaves the questions to the page that
      // shows: it took them, so "sport is null" and a screen that stood still (Big text, 2027-01-02).
      if (window !== window.top && !innerWidth) { await new Promise((z) => setTimeout(z, 300)); continue; }
      try { const r = await f("/__cmd?pid=" + pid, { cache: "no-store" }); if (r.status !== 200) { await new Promise((z) => setTimeout(z, 300)); continue; } c = await r.json(); }
      catch { await new Promise((z) => setTimeout(z, 1000)); continue; }
      let out;
      try { out = { id: c.id, value: await (0, eval)(c.code) }; } catch (e) { out = { id: c.id, error: String(e && e.message || e) }; }
      try { JSON.stringify(out); } catch { out = { id: c.id, value: null }; }
      await f("/__res", { method: "POST", body: JSON.stringify(out) }).catch(() => {});
    }
  })();
})();`;
let current = null, seq = 0, down = false;
const pageErrors = [], queue = [], inflight = new Map(), polls = [];
const body = (req) => new Promise((r) => { let d = ""; req.on("data", (c) => d += c); req.on("end", () => { try { r(JSON.parse(d)); } catch { r({}); } }); });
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
const NETWORK = /Failed to fetch|NetworkError|network error|aborted|AbortError|ERR_|Load failed|status of [45]\d\d|AJAXError|Failed to load resource|tile|WebGL|GL_|Unrecognized feature|Access-Control|CORS|Error injecting safe area CSS|cancelled|The network connection was lost|could not connect|offline|timed out/i;
createServer(async (req, res) => {
  // "Down": the runner's site doesn't answer at all (a phone with no connection opening the app for the first time).
  if (down) { req.socket.destroy(); return; }
  const u = new URL(req.url, "http://x");
  if (u.pathname === "/__tc.js") { res.writeHead(200, { "content-type": "text/javascript", "cache-control": "no-store" }).end(BRIDGE.replace("__NOLOC__", String(noLoc)).replace("__CUT__", String(cut))); return; }
  if (u.pathname === "/__cmd") {
    const pid = u.searchParams.get("pid");
    if (pid !== current) { current = pid; for (const [, w] of inflight) w.done({ error: "page reloaded" }); inflight.clear(); }
    const c = queue.shift();
    if (c) { inflight.set(c.id, c); res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify({ id: c.id, code: c.code })); return; }
    const p = { res, pid, t: setTimeout(() => { const i = polls.indexOf(p); if (i >= 0) polls.splice(i, 1); res.writeHead(204).end(); }, 15000) };
    polls.push(p); kick(); return;
  }
  if (u.pathname === "/__res") { const b = await body(req); const w = inflight.get(b.id); if (w) { inflight.delete(b.id); w.done(b); } res.writeHead(204).end(); return; }
  if (u.pathname === "/__log") { const b = await body(req); if (b.msg && !NETWORK.test(b.msg)) pageErrors.push(b.msg); res.writeHead(204).end(); return; }
  // (The iPhone's test build has no offline helper, which needs the real site's address: its page still comes from here.)
  if (cut && !ios) { req.socket.destroy(); return; }
  let path, file;
  try { path = decodeURIComponent(u.pathname).replace(/^\/+/, "") || "index.html"; file = normalize(join(root, path)); } catch { res.writeHead(400).end(); return; }
  if (/^data\//.test(path)) {
    // (The body is read before the answer starts: a download cut off half way, then answered again below, stopped this
    // server with "Cannot write headers after they are sent" and the app lost its page, 2026-12-04.)
    try { const r = await fetch(LIVE + path + (u.search || "")); if (r.ok) { const b = Buffer.from(await r.arrayBuffer()); res.writeHead(200, { "content-type": r.headers.get("content-type") || "application/octet-stream" }).end(b); return; } } catch {}
  }
  try {
    const rel = relative(root, file);
    if (!file.startsWith(root) || /^(\.git|\.github|scripts|supabase|ios-app|android-app|out|node_modules)(\/|$)/.test(rel)) throw new Error("not served");
    let data = await readFile(file);
    if (extname(file) === ".html") data = Buffer.from(String(data).replace(/<head([^>]*)>/i, `<head$1><script src="/__tc.js"></script>`));
    // (this test's own line never goes through the helper)
    if (path === "sw.js" && realSw) data = Buffer.concat([Buffer.from('self.addEventListener("fetch", (e) => { if (new URL(e.request.url).pathname.startsWith("/__")) e.stopImmediatePropagation(); });\n'), data]);
    else if (path === "sw.js") data = Buffer.from("self.addEventListener('install', () => self.skipWaiting()); self.addEventListener('activate', (e) => e.waitUntil(self.registration.unregister()));");
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream", "cache-control": "no-store" }).end(data);
  } catch {
    try { const r = await fetch(LIVE + path + (u.search || "")); const b = Buffer.from(await r.arrayBuffer()); res.writeHead(r.status, { "content-type": r.headers.get("content-type") || "application/octet-stream" }).end(b); }
    catch { if (!res.headersSent) res.writeHead(502).end(); }
  }
}).listen(8080, "127.0.0.1");

function js(code, ms = 45000) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    const t = setTimeout(() => { const i = queue.findIndex((c) => c.id === id); if (i >= 0) queue.splice(i, 1); inflight.delete(id); reject(new Error("the page didn't answer")); }, ms);
    queue.push({ id, code, done: (r) => { clearTimeout(t); r.error ? reject(new Error(r.error)) : resolve(r.value); } });
    kick();
  });
}
const jsq = (code, d = null, ms = 20000) => js(code, ms).catch(() => d);
async function pageUp(ms = 60000) {
  const t = Date.now();
  while (Date.now() - t < ms) { if (await js("document.readyState === 'complete' && !!document.getElementById('map')", 5000).catch(() => false)) return true; await sleep(1000); }
  return false;
}

// ---------- the phone ----------
const phone = {
  shot(f) { ios ? tryp(`xcrun simctl io booted screenshot --type=png "${f}"`, 30000) : tryp(`adb exec-out screencap -p > "${f}"`, 30000); },
  launch() { ios ? tryp(`xcrun simctl launch booted ${APP}`) : tryp(`adb shell am start -W -n ${APP}/.MainActivity`); },
  kill() { ios ? tryp(`xcrun simctl terminate booted ${APP}`) : tryp(`adb shell am force-stop ${APP}`); },
  running() {
    if (ios) return /^\d+$/.test(tryp(`xcrun simctl spawn booted launchctl list | grep UIKitApplication:${APP}`).trim().split(/\s+/)[0] || "");
    return /com\.allduf\.trailfinder/.test(tryp("adb shell \"dumpsys activity activities | grep -E 'ResumedActivity|topResumedActivity'\""));
  },
  // Only the crash lines new since the last look. Which process went down and why go to the log and the download (the
  // whole buffer in crash-N.txt): "The system died" on 12-07 (Tough conditions, dark mode) didn't say whose crash it was.
  crash() {
    if (ios) return "";
    const c = tryp("adb logcat -d -b crash").trim(); if (!c || c === phone._c) return "";
    const fresh = c.startsWith(phone._c) ? c.slice(phone._c.length) : c; phone._c = c;
    try { writeFileSync(join(OUT, `crash-${++phone._n}.txt`), fresh); } catch {}
    const who = [...new Set(fresh.split("\n").filter((l) => /FATAL|Process: |WATCHDOG|system_server|>>> /.test(l)).map((l) => l.replace(/^.*?(?:AndroidRuntime|DEBUG|libc|Watchdog)\s*:\s*/, "").trim()))].slice(0, 12);
    if (who.length) console.log("    crash lines: " + who.join(" | ").slice(0, 900));
    // Not this app's: the simulator's own Android restarting, told by Google's own process (2026-12-29, busy machine), and
    // Android's test tool (uiautomator, stuck() above) stopping (PR 1534, 2026-12-28). Each crash is read by itself: any
    // other one still counts. Said in the log; whether the app is still open is checked after.
    const each = fresh.split(/(?=^.*(?:FATAL EXCEPTION|\*\*\* \*\*\* \*\*\*))/m).filter((c) => /FATAL EXCEPTION|\*\*\* \*\*\* \*\*\*/.test(c));
    const notOurs = (c) => !c.includes(APP) && (/FATAL EXCEPTION: UiAutomation/.test(c) || (/Process: com\.google\.android\.gms\b/.test(c) && /DeadSystemException/.test(c)));
    if (each.length && each.every(notOurs)) { console.log("::warning::Tough conditions: something else on the simulator stopped, not the app"); return ""; }
    return "APP CRASHED: " + ((fresh.match(/(?:Exception|Error|signal)[^\n]*/) || [fresh.slice(-160)])[0]).slice(0, 200);
  },
  // "Trail Finder isn't responding" (Android, after 5 s): it covered the app and took every tap, so 8 steps in a row failed
  // on it (2026-12-27; the app was waiting for the simulator's own drawing). Answered "Wait", as a person would, and said
  // in the log: closing 3D waits for the frame being drawn, which
  // takes this simulator up to 5 s and a phone a few milliseconds. An app that doesn't come back after it is a failure.
  async stuck() {
    if (ios) return "";
    await phone.boxAway();
    // (counted in the whole run's log, android.sh: the phone's own forgets its first minutes)
    let n = 0; try { n = readFileSync(join(OUT, "logcat.txt"), "utf8").split(`ANR in ${APP}`).length - 1; } catch {}
    if (n <= phone._stuck) return "";
    phone._stuck = n;
    tryp("adb shell uiautomator dump /sdcard/tc.xml", 40000);
    const b = tryp("adb shell cat /sdcard/tc.xml").match(/text="Wait"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/) || tryp("adb shell cat /sdcard/tc.xml").match(/aerr_wait"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    if (b) { tryp(`adb shell input tap ${(+b[1] + +b[3]) >> 1} ${(+b[2] + +b[4]) >> 1}`); await sleep(2000); }
    console.log(`::warning::Tough conditions: the app didn't answer the phone for 5 s, ${n} so far${b ? "; Wait tapped" : ""}`);
    // The app's own main thread (TrailMap.layer runs there): it answers again, or it is stuck.
    return (await jsq(`Promise.race([window.Capacitor.Plugins.TrailMap.layer({ key: "tf-none", data: "" }).then(() => true, () => true), new Promise((r) => setTimeout(() => r(false), 30000))])`, false, 40000)) ? "" : "the app stopped answering and didn't come back in 30 s";
  },
  // The simulator's own box ("Process system isn't responding", Google's apps): answered "Wait" too. On 2026-12-29 the
  // whole simulator stood still for 3 minutes, and its box took every tap after that, so "Niseko: 3D" failed. The app's own
  // box is stuck()'s, which counts it and checks that the app comes back.
  async boxAway() {
    for (let i = 0; !ios && i < 3; i++) {
      const of = (tryp(`adb shell "dumpsys window | grep mCurrentFocus"`, 15000).match(/Not Responding: ([\w.]+)/) || [])[1];
      if (!of || of === APP) return;
      tryp("adb shell uiautomator dump /sdcard/tc.xml", 40000);
      const b = tryp("adb shell cat /sdcard/tc.xml").match(/text="Wait"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
      if (b) tryp(`adb shell input tap ${(+b[1] + +b[3]) >> 1} ${(+b[2] + +b[4]) >> 1}`);
      console.log(`::warning::Tough conditions: the simulator's own box over the app (${of} isn't responding)${b ? "; Wait tapped" : ""}`);
      await sleep(2000);
    }
  },
  // The phone's own settings.
  dark(on) { ios ? tryp(`xcrun simctl ui booted appearance ${on ? "dark" : "light"}`) : tryp(`adb shell cmd uimode night ${on ? "yes" : "no"}`); },
  text(size) { ios ? tryp(`xcrun simctl ui booted content_size ${size || "large"}`) : tryp(`adb shell settings put system font_scale ${size || "1.0"}`); },
  home() { ios ? tryp("xcrun simctl launch booted com.apple.Preferences") : tryp("adb shell input keyevent KEYCODE_HOME"); },
  memory() { ios ? tryp("xcrun simctl spawn booted notifyutil -p UISimulatedMemoryWarningNotification") : tryp(`adb shell am send-trim-memory ${APP} RUNNING_CRITICAL`); },
};
phone._c = tryp("adb logcat -d -b crash").trim(); phone._n = 0; phone._stuck = 0;

// The share of a screenshot that is (nearly) black, in the middle of the screen where the map is: a 3D map that drew
// nothing is black there (alex's iPhone 2026-11-26). Reads the PNG itself (8-bit RGB or RGBA, as the simulators save).
const blackShare = (file) => (middle(file) || {}).black ?? null;
// The same part in 8 x 8 squares: the share of them that is black, and the share that is one even colour (nothing drawn
// there). By squares, so a dashed line, a name or a pin over an empty map doesn't count as a map.
function middle(file) {
  try {
    const b = readFileSync(file);
    let w = 0, h = 0, type = 0, depth = 0; const idat = [];
    for (let o = 8; o < b.length;) {
      const len = b.readUInt32BE(o), kind = b.toString("ascii", o + 4, o + 8), d = b.subarray(o + 8, o + 8 + len);
      if (kind === "IHDR") { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; type = d[9]; }
      if (kind === "IDAT") idat.push(d);
      o += 12 + len;
    }
    if (depth !== 8 || (type !== 2 && type !== 6)) return null;
    const bpp = type === 6 ? 4 : 3, raw = inflateSync(Buffer.concat(idat)), stride = w * bpp, px = Buffer.alloc(h * stride);
    for (let y = 0; y < h; y++) {
      const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), row = px.subarray(y * stride, (y + 1) * stride), up = y ? px.subarray((y - 1) * stride, y * stride) : null;
      for (let x = 0; x < stride; x++) {
        const a = x >= bpp ? row[x - bpp] : 0, u = up ? up[x] : 0, c = up && x >= bpp ? up[x - bpp] : 0;
        const p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c);
        row[x] = (src[x] + [0, a, u, (a + u) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? u : c][f]) & 255;
      }
    }
    let dark = 0, n = 0; const cells = Array.from({ length: 64 }, () => [0, 0, 0, 0]);
    for (let y = Math.floor(h * 0.25); y < h * 0.6; y += 4) for (let x = Math.floor(w * 0.1); x < w * 0.9; x += 4) { const i = y * stride + x * bpp; const v = (px[i] + px[i + 1] + px[i + 2]) / 3, c = cells[Math.min(7, Math.floor(((y / h - 0.25) / 0.35) * 8)) * 8 + Math.min(7, Math.floor(((x / w - 0.1) / 0.8) * 8))];
      n++; c[0]++; c[1] += v; c[2] += v * v; if (v < 15) { dark++; c[3]++; } }
    return n ? { black: dark / n, blackSquares: cells.filter((c) => c[3] > c[0] * 0.9).length / 64, even: cells.filter((c) => c[2] / c[0] - (c[1] / c[0]) ** 2 < 2.25).length / 64 } : null;
  } catch { return null; }
}

// Is the app still open? The simulator's process list (launchctl) can miss a running app for a moment: on 2026-12-10 the
// iPhone job's first step after a fresh simulator start said "the app isn't open any more" twice (Turned sideways, which
// on the iPhone only reads Info.plist), with no crash report. The list is asked up to 3 times, and the page is asked too:
// the page lives in the app, so a page that answers means the app is open. A real crash stops both.
async function alive() {
  for (let i = 0; i < 3; i++) {
    if (phone.running()) return true;
    if ((await jsq("1", null, 5000)) === 1) { console.log("    (the process list missed the app, but its page answered: open)"); return true; }
    await sleep(2000);
  }
  if (ios) console.log("    launchctl: " + (tryp(`xcrun simctl spawn booted launchctl list | grep -i trailfinder`).trim().slice(0, 300) || "(no line for the app)"));
  return false;
}

// ---------- steps ----------
const steps = [];
let cond = "";
// The simulated Android phone's own system. On 2026-12-30 (PR 1566) it stopped answering ("ANR in system") and started
// again during "Dark mode: MTB", which closed every app, and the step blamed ours. A new number here means that: the step
// is done once more, and only a phone that stayed up can say the app closed. The app closing by itself still fails.
const systemPid = () => (ios ? "" : tryp("adb shell pidof system_server", 15000).trim());
async function step(name, fn, settle = 1500, again = false) {
  const e0 = pageErrors.length, sys = systemPid();
  let note = "";
  try { const r = await fn(); if (typeof r === "string") note = r; } catch (e) { note = String(e.message || e).split("\n")[0].slice(0, 200); }
  await sleep(settle);
  const problems = note ? [note] : [];
  const c = phone.crash();
  if (c) problems.push(c);
  const slow = await phone.stuck();
  if (slow) problems.push(slow);
  if (!(await alive())) {
    // (the new system may still be starting: its number is asked for up to a minute)
    let now = systemPid();
    for (let i = 0; sys && !now && i < 20; i++) { await sleep(3000); now = systemPid(); }
    // ("The system died" in the app's own log is how Android ends every app when that happens, DeadSystemException, not a
    // crash of ours; it counts only with a new system number.)
    const restarted = (!c || /The system died/.test(c)) && !!sys && now !== sys;
    if (restarted) for (let i = 0; i < 40 && tryp("adb shell getprop sys.boot_completed", 15000).trim() !== "1"; i++) await sleep(3000);
    phone.launch(); await pageUp();
    if (restarted && !again) {
      console.log(`::warning::Tough conditions: the simulated phone's own system started again during "${cond}: ${name}"; the step is done once more (it said: ${problems.join(" · ") || "nothing"})`);
      return step(name, fn, settle, true);
    }
    problems.push("the app isn't open any more");
  }
  const wide = await jsq("document.documentElement.scrollWidth - innerWidth", 0);
  if (wide > 2) problems.push(`page is ${wide} px wider than the screen`);
  problems.push(...pageErrors.slice(e0));
  const file = `${String(steps.length + 1).padStart(3, "0")}-${(cond + "-" + name).toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 70)}.png`;
  phone.shot(join(OUT, file));
  steps.push({ cond, name, ok: !problems.length, problems, shot: file });
  writeFileSync(join(OUT, "steps.json"), JSON.stringify(steps, null, 1));
  console.log(`${problems.length ? "✗" : "✓"} ${cond}: ${name}${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
const click = (sel) => js(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return "not found: ${sel.replace(/"/g, "'")}"; b.scrollIntoView({ block: "center" }); b.click(); return ""; })()`).catch((e) => `couldn't tap ${sel}: ${e.message}`);
const closeAll = () => jsq(`(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); const l = document.getElementById("lmClose"); if (l && l.offsetParent) l.click(); const m = document.querySelector("#tabbar [data-nav=map]"); if (m) m.click(); })()`);
const isNative = () => jsq("!!(window.tfNative && window.tfNative.isOpen && window.tfNative.isOpen())", false);
async function pick(sp) {
  await click("#sportMapBtn"); await sleep(700);
  await click(`#sportMenu [data-sport=${sp}]`); await sleep(sp === "ski" ? 9000 : 5000);
  const v = await jsq(`document.getElementById("sport").value`);
  return v === sp ? "" : `sport is ${v}, not ${sp}`;
}
// Where the page starts on the screen (status bar, cutout): a probe over the whole page takes one adb tap. With Skiing's
// native map under the page, a touch where the page shows nothing goes to that map (a clear probe counted as nothing, and
// the map opened a spot card), so the probe has a colour, the page gets a moment to tell the map, and there are three tries. (One try, too soon, gave 0: every tap after it landed a status bar too high and none reached the 3D
// button, which passed unseen while an open map counted as 3D, 2026-12-27.) It doesn't change in a run: kept once read.
async function remeasure(ih, dpr) {
  for (let i = 0; i < 3; i++) {
    await phone.boxAway();
    await jsq(`(() => { window.__tapY = null; document.getElementById("__probe")?.remove(); const d = document.createElement("div"); d.id = "__probe"; d.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:rgba(255,255,255,.02)";
      d.addEventListener("touchstart", (e) => { window.__tapY = e.touches[0].clientY; e.preventDefault(); e.stopPropagation(); }, { passive: false }); document.body.append(d); })()`);
    await sleep(1500 * (i + 1));
    const y = Math.round(ih * dpr * 0.45);
    tryp(`adb shell input tap 20 ${y}`);
    await sleep(1500);
    const cy = await jsq("window.__tapY");
    await jsq(`document.getElementById("__probe")?.remove()`);
    if (cy != null) { topPx = Math.round(y - cy * dpr); await sleep(1000); return; }   // (the map under the page hears the probe is gone)
  }
  console.log("    (where the page starts on the screen couldn't be read)");
}
// A real finger on Android (native 3D opens for a real tap there), a page click on the iPhone.
let topPx = null;
async function tap(sel) {
  if (ios) return click(sel);
  const r = await js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: "center" }); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, dpr: devicePixelRatio, ih: innerHeight }; })()`);
  if (!r) return `not found: ${sel}`;
  if (topPx == null) await remeasure(r.ih, r.dpr);
  // The finger must reach the element: Skiing's 3D tap was missed now and then (tap reached 3D: 0x, 12-07 runs on #1168
  // and #1170, also before native 3D went on for Android testers). A miss is tried once more, with the screen offset
  // measured again, and what the finger really landed on is kept for the step's reason. Still a real finger: anything
  // covering the element still blocks it. Never a second tap once the first one reached the page (3D would close again).
  const WATCH_TAP = `(() => { window.__tapHit = 0; window.__tapAt = ""; const e = document.querySelector(${JSON.stringify(sel)});
    if (e && !e.__tapWatch) { e.__tapWatch = 1; e.addEventListener("touchstart", () => window.__tapHit++, { capture: true, passive: true }); }
    if (!window.__tapDoc) { window.__tapDoc = 1; document.addEventListener("touchstart", (v) => { const t = v.touches[0], u = v.target;
      window.__tapAt = (u.tagName || "").toLowerCase() + (u.id ? "#" + u.id : "") + (typeof u.className === "string" && u.className ? "." + u.className.trim().split(" ").filter(Boolean).slice(0, 2).join(".") : "") + " at " + Math.round(t.clientX) + "," + Math.round(t.clientY); }, { capture: true, passive: true }); } })()`;
  const where = `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: "center" }); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, dpr: devicePixelRatio }; })()`;
  const opening = `!!((document.documentElement.classList.contains("tf-under") && /2D/.test((document.getElementById("btn3d") || {}).textContent)) || [...document.querySelectorAll("#tfRisk [data-rk=ok]")].some((b) => b.getClientRects().length))`;
  await jsq("window.__tapMiss = ''");
  await jsq(WATCH_TAP);
  let p = r;
  for (let i = 0; i < 2; i++) {
    tryp(`adb shell input tap ${Math.round(p.x * p.dpr)} ${Math.round(p.y * p.dpr + (topPx || 0))}`);
    await sleep(700);
    let hit = await jsq("window.__tapHit", null);
    if (hit === 0) { await sleep(2500); hit = await jsq("window.__tapHit", null); }   // a busy page may take the touch late
    if (hit == null) { await jsq("window.__tapMiss = 'the page did not answer after the tap'"); return ""; }
    if (hit > 0) { if (i) await jsq("window.__tapMiss += ' (the second tap reached it)'"); return ""; }
    const at = await jsq("window.__tapAt", "");
    await jsq(`window.__tapMiss = ${JSON.stringify((i ? "; again " : "") + (at || "nothing on the page (no touch reached it)"))}`);
    if (i || (await jsq(opening, true))) break;
    await remeasure(r.ih, r.dpr); await jsq("window.__tapAt = ''");
    p = await js(where);
    if (!p) { await jsq("window.__tapMiss += '; then the element was gone'"); return `not found after a missed tap: ${sel}`; }
  }
  return "";
}
// What the page did while 3D was asked for, said when it didn't open: whether the tap reached the 3D button, the notes
// shown, and the native map's own lines (usage log). "native 3D didn't open" alone, on Android in Skiing now and then
// since 2026-11-30 (and on 12-02 and 12-04 on main), couldn't be traced.
const WATCH = `(() => { if (window.__w3d) return; const w = window.__w3d = { taps: 0, toasts: [], uses: [], t0: Date.now() };
  // (On the document: native-map.js takes the tap first and stops it, so a counter on the button itself always said 0.)
  document.addEventListener("click", (e) => { if (e.target.closest && e.target.closest("#btn3d")) w.taps++; }, true);
  if (window.tfToast) { const t = window.tfToast; window.tfToast = function (m, ...a) { w.toasts.push(String(m).slice(0, 90)); return t.call(this, m, ...a); }; }
  if (window.tfUse) { const u = window.tfUse; window.tfUse = function (k, x, ...a) { w.uses.push(Math.round((Date.now() - w.t0) / 100) / 10 + "s " + k + " " + String(x).slice(0, 90)); return u.call(this, k, x, ...a); }; } })()`;
const WHY = `(() => { const w = window.__w3d || {}; return "tap reached 3D: " + (w.taps || 0) + "x · under: " + document.documentElement.classList.contains("tf-under")
  + " · button: " + ((document.getElementById("btn3d") || {}).textContent || "").trim() + (window.__tapMiss ? " · finger landed on: " + window.__tapMiss : "") + (w.toasts && w.toasts.length ? " · notes: " + w.toasts.join(" | ") : "")
  + (w.uses && w.uses.length ? " · log: " + w.uses.filter((x) => /native|3D/i.test(x)).slice(-6).join(" | ") : ""); })()`;
// Native 3D in the sport picked: open under the page, which shows it only once it has drawn, or fail. The simulator draws
// without a graphics card, so it gets more time than a phone (how fast it opens is timed on real phones: real-phones.yml,
// real-iphone.yml). When the app itself gave up on a map with no picture in 8 s, 3D is tapped once more, as a person
// would, and the log says so: a map that never draws fails both times, and
// a second map given up on in the same run fails too.
let gaveUp = 0;
const GAVE_UP = `((window.__w3d || {}).toasts || []).filter((t) => /couldn't draw|may not draw/i.test(t)).length`;
const shows3d = () => jsq(`!!(window.tfNative && window.tfNative.isOpen && window.tfNative.isOpen()) && document.documentElement.classList.contains("tf-under") && /2D/.test((document.getElementById("btn3d") || {}).textContent)`, false);   // tipped: the button offers the 2D map
const ABOVE = `document.documentElement.classList.contains("tf-under")`;   // the native map is under the page (seen from above, when shows3d says no)
async function open3d() {
  await jsq(WATCH);
  // Skiing's map may still be opening, and may tip into 3D by itself: a tap just then would take it out of 3D again
  // (2026-12-27). It has settled once nothing
  // changed for 4 s (45 s at most: the app's own 15 s limit, then 3D opening after it).
  const t0 = Date.now(), secs = () => (Date.now() - t0) / 1000;
  for (let was = "", same = 0; same < 4 && secs() < 45;) {
    const now = await jsq(`(window.tfNative && window.tfNative.isOpen && window.tfNative.isOpen() ? "open " : "") + ${ABOVE} + (document.getElementById("btn3d") || {}).textContent`, "");
    same = now === was && now && !/^open false/.test(now) ? same + 1 : 0; was = now;   // "open false": still waiting for its pictures
    await sleep(1000);
  }
  if (await shows3d()) { console.log(`    (native 3D opened by itself, ${Math.round(secs())} s)`); return ""; }
  const hung = await phone.stuck(); if (hung) return hung;   // the phone's own question over the app, from the 3D map closed before
  for (let i = 0; i < 2; i++) {
    const before = await jsq(GAVE_UP, 0), r = await tap3d(); if (r) return r;
    const from = secs();
    let noted = 0, tapped = from;
    while (secs() < from + 40) {
      if (await shows3d()) { await sleep(2000); console.log(`    (native 3D showed ${Math.round(secs() - from)} s after the tap${i ? ", at the second try" : ""})`); return ""; }
      if (!noted && (await jsq(GAVE_UP, 0)) > before) noted = secs();
      if (noted && secs() > noted + 8) break;   // the app's own note, and 3D not back by itself 8 s later
      // Still seen from above 12 s after the tap: the tap was missed, or tipped it back down as it opened in 3D.
      if (secs() > tapped + 12 && (await jsq(ABOVE, false))) { const m = await tap3d(); if (m) return m; tapped = secs(); }
      await sleep(1000);
    }
    if (!noted) break;
    if (!i) console.log(`::warning::Tough conditions: the app gave up on a map with no picture: ${await jsq(WHY, "")}`);
    if (++gaveUp > 1) return `the app gave up on a map with no picture, ${gaveUp} times in this run (${await jsq(WHY, "")})`;
  }
  return `native 3D didn't open (${await jsq(WHY, "")})`;
}
async function tap3d() {
  const r = await tap("#btn3d"); if (r) return r;
  await sleep(2500);
  if (await jsq(`(() => { const b = document.querySelector("#tfRisk [data-rk=ok]"); if (b && b.getClientRects().length) { b.click(); return true; } return false; })()`, false)) { await sleep(1500); if (!(await isNative())) return tap("#btn3d"); }
  return "";
}
const close3d = async () => { await jsq(`(() => { const T = window.Capacitor && window.Capacitor.Plugins.TrailMap; return T && T.close ? T.close().then(() => true, () => false) : false; })()`); await sleep(2500); };
// The screen now, with native 3D asked for: is it still open, and is the map black? Not the page's note that 3D couldn't
// draw: its words stay in the page after it goes, and failed a 3D map that was on screen (2026-12-26, dark mode and no
// signal, Android). A map that couldn't draw is closed by the app, so it isn't open here.
async function drawn(what) {
  const f = join(OUT, `check-${Date.now()}.png`);
  phone.shot(f);
  const k = blackShare(f);
  if (!(await isNative())) return `${what}: the 3D map isn't open any more (${await jsq(WHY, "")})`;
  if (k != null && k > 0.6) return `${what}: the map is black (${Math.round(k * 100)}% of the middle of the screen)`;
  return "";
}
// Text too faint on its background, and bottom-bar words cut (as scripts/conditions-test.mjs, run in the page).
const FAINT = `(() => {
  // Any colour the browser gives (rgb(), color(srgb 0-1), color-mix...): drawn on a 1-pixel canvas and read back.
  const cx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const parse = (c) => {
    if (!c || c === "transparent") return null;
    cx.fillStyle = "rgba(1, 2, 3, 0)"; cx.fillStyle = String(c);
    if (cx.fillStyle === "rgba(1, 2, 3, 0)") return null;   // a colour the canvas doesn't know
    cx.clearRect(0, 0, 1, 1); cx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = cx.getImageData(0, 0, 1, 1).data; return { r, g, b, a: a / 255 };
  };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const behind = (el) => { for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.backgroundImage && s.backgroundImage !== "none") return null; const c = parse(s.backgroundColor); if (c && c.a >= 0.6) return c; } return parse(getComputedStyle(document.body).backgroundColor); };
  const out = [];
  for (const el of document.querySelectorAll("body *")) {
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();
    if (!own || !el.getClientRects().length || el.closest(".leaflet-pane, .leaflet-control-attribution, svg, [aria-hidden=true], .tf-toast")) continue;
    const r = el.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) continue;
    const s = getComputedStyle(el); if (s.visibility === "hidden" || +s.opacity < 0.3) continue;
    const fg = parse(s.color), bg = behind(el); if (!fg || !bg || fg.a < 0.5) continue;
    const a = lum(fg), b = lum(bg), k = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (k < 2.5) out.push('"' + own.slice(0, 30) + '" ' + k.toFixed(1));
  }
  return [...new Set(out)].slice(0, 8);
})()`;
const FIT = `(() => {
  const out = [];
  document.querySelectorAll("#tabbar button[data-nav]").forEach((b) => { if (b.offsetParent && (b.scrollWidth > b.clientWidth + 2 || b.scrollHeight > b.clientHeight + 2)) out.push("bottom bar: " + b.textContent.trim()); });
  for (const el of document.querySelectorAll("button, a[href], input, select")) {
    if (!el.getClientRects().length || el.closest(".leaflet-control-attribution, [hidden]")) continue;
    const r = el.getBoundingClientRect(); if (!r.width || r.bottom < 0 || r.top > innerHeight || (r.right <= innerWidth + 1 && r.left >= -1)) continue;
    let s = false; for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) { const o = getComputedStyle(e).overflowX; if ((o === "auto" || o === "scroll") && e.scrollWidth > e.clientWidth) { s = true; break; } }
    if (!s) out.push("cut off: " + (el.textContent || el.getAttribute("aria-label") || el.id).trim().slice(0, 24));
  }
  return [...new Set(out)].slice(0, 8);
})()`;
// Dark mode on or off. On Android the app is closed first and the simulator given time to settle: on 12-07 its own
// system process died about 60 s after the switch (every app on it crashed with "The system died", the app included,
// in 4 runs that day; the app takes dark mode without restarting, configChanges uiMode). The steps then check the app on
// a settled phone. A restart of the simulator's system is said in the log, never hidden.
async function darkSwitch(on) {
  if (ios) { phone.dark(on); return restart(); }
  phone.kill(); await sleep(1500);
  const pid = () => tryp("adb shell pidof system_server").trim();
  const was = pid();
  phone.dark(on);
  let now = "";
  for (let t = 0; t < 120; t += 5) {
    await sleep(5000);
    now = pid();
    if (t >= 25 && now && tryp("adb shell getprop sys.boot_completed").trim() === "1" && /yes|no/.test(tryp("adb shell cmd uimode night", 10000))) break;
  }
  if (now !== was) {
    console.log(`  (the simulator's own system restarted after the dark mode switch: system_server ${was || "?"} -> ${now || "?"}; waited for it)`);
    await sleep(20000);
    phone.crash();   // the crashes that restart caused in the phone's own apps, in the log and the download, not the next step's
  }
  await restart();
}
async function restart() {
  phone.kill(); await sleep(2000); phone.launch();
  if (!(await pageUp(90000))) { phone.kill(); await sleep(2000); phone.launch(); await pageUp(90000); }
  await sleep(3000);
  await jsq(`(() => { const b = document.querySelector("dialog.tf-terms [data-terms=ok]"); if (b) b.click(); })()`);
  await closeAll();
}

// ---------- the conditions ----------
// The iPhone simulator's signal: the Mac's own connection is cut, all but GitHub's addresses, or the job itself is
// cancelled (as scripts/side-by-side/signal.mjs, 2026-12-02). Android has airplane mode.
function signal(on) {
  if (!ios) { tryp(`adb shell cmd connectivity airplane-mode ${on ? "disable" : "enable"}`); return true; }
  if (on) { tryp("sudo pfctl -q -f /etc/pf.conf 2>&1 || true"); return true; }
  let gh = [];
  try { gh = [...new Set(Object.values(JSON.parse(tryp("curl -s --max-time 20 https://api.github.com/meta") || "{}")).filter(Array.isArray).flat().filter((x) => typeof x === "string" && /^\d+\.\d+\.\d+\.\d+\/\d+$/.test(x)))]; } catch {}
  if (!gh.length) return false;
  const IF = tryp("route -n get default | awk '/interface:/{print $2}'").trim() || "en0", f = join(OUT, "gh-nets.txt"), p = join(OUT, "pf.conf");
  writeFileSync(f, gh.join("\n") + "\n");
  writeFileSync(p, [`table <gh> persist file "${f}"`, `pass quick on ${IF} from any to <gh>`, `pass quick on ${IF} from <gh> to any`,
    `pass quick on ${IF} proto { tcp, udp } from any to any port 53`, `pass quick on ${IF} proto { tcp, udp } from any port 53 to any`, `block return quick on ${IF} all`].join("\n") + "\n");
  tryp(`sudo pfctl -q -f "${p}" 2>&1; sudo pfctl -q -E 2>&1 || true`);
  return !tryp("curl -s --max-time 8 -o /dev/null -w '%{http_code}' https://tiles.openfreemap.org/planet").includes("200");
}
const PLACES = [{ name: "Whistler", box: [50.10, -122.97, 50.12, -122.94] }, { name: "Niseko", box: [42.85, 140.68, 42.87, 140.71] }];
async function savedMap() {
  cond = "Saved map, no signal";
  // With signal, as a person the evening before: both places saved, then the phone's own copy of each.
  realSw = true;
  await restart(); await pick("ski");
  await jsq(`(() => { localStorage.setItem("trailfinder-signed-in", "1"); localStorage.setItem("tf-offline-3d", "1"); window.__off = null; window.Capacitor.Plugins.TrailMap.addListener("offlinePacks", (r) => { window.__off = r; }); })()`);
  let saved = 0, ready = false;
  for (const p of PLACES) await step(`${p.name}: saved in Offline maps`, async () => {
    await js(`window.tfOffline.saveBox(${JSON.stringify(p.box)}, ${JSON.stringify(p.name)})`);
    let st = null;
    for (const t0 = Date.now(); Date.now() - t0 < 300_000; await sleep(3000)) {
      st = await jsq(`window.tfOffline.status(${JSON.stringify(p.name)})`);
      if (st && st.state === "saved") { saved++; console.log(`    (${Math.round((Date.now() - t0) / 1000)} s)`); return ""; }
      if (st && st.state === "missing") return `${st.missing} files missing`;
    }
    return `still saving after 5 min (${JSON.stringify(st)})`;
  });
  if (saved < PLACES.length) return;
  await step("the phone's own copy of both", async () => {
    let a = [];
    for (const t0 = Date.now(); Date.now() - t0 < 300_000; await sleep(3000)) {
      a = Object.values((await jsq("window.__off", {}) || {}).areas || {});
      if (a.length >= PLACES.length && a.every((x) => x.saved)) { ready = true; console.log(`    (${Math.round((Date.now() - t0) / 1000)} s, ${a.map((x) => Math.round(x.bytes / 1e6) + " MB").join(" and ")})`); return ""; }
    }
    return `not finished after 5 min (${JSON.stringify(a)})`;
  });
  if (!ready) return;
  if (!ios) { await restart(); await step("the page keeps its own files", async () => ((await jsq("!!(navigator.serviceWorker && navigator.serviceWorker.controller)", false)) ? "" : "the offline helper (sw.js) doesn't run the page")); }

  // The next day: closed, no signal, opened.
  phone.kill(); await sleep(2000);
  cut = true;
  if (!signal(false)) { signal(true); cut = false; console.log("::warning::Saved map, no signal: the Mac's connection couldn't be cut here, skipped"); phone.launch(); await pageUp(); return; }
  await sleep(6000);
  try {
    phone.launch();
    await step("the app opens", async () => { if (!(await pageUp(60000))) return "not open 60 s after the tap"; return (await jsq("navigator.onLine", true)) ? "the page still says there is signal" : ""; }, 8000);
    const go = async (lat, lng, zoom) => { await jsq(`window.tfLeaflet.setView([${lat}, ${lng}], ${zoom}, { animate: false })`); await sleep(7000); };
    // Seen from above, Skiing's map is the phone's own once it has drawn everything, or the page's own flat map, which
    // stays when that takes over 15 s (native-map.js, flatFails; the first run here, 2026-12-28: with no signal the
    // pictures past the saved edge never come). A person sees either one, so either must draw; the log says which. Not
    // on the iPhone: its test page has no offline helper, so only the phone's own map can be judged there.
    const fromAbove = async (draw) => {
      if (await shows3d()) { await click("#btn3d"); await sleep(4000); }   // it may open tipped into 3D: back to the flat map first
      for (let i = 0; i < 15 && !(await jsq(ABOVE, false)); i++) await sleep(1000);
      const own = await jsq(ABOVE, false);
      console.log(`    (seen from above: ${own ? "the phone's own map" : "the page's flat map"}${!own && ios ? ", not judged here" : ""})`);
      return own || !ios ? draw() : "";
    };
    // The middle of the screen has a map on it: no black squares, not mostly empty.
    const there = async (what) => {
      const f = join(OUT, `check-${steps.length}-${Date.now()}.png`); phone.shot(f);
      const m = middle(f); if (!m) return `${what}: the screenshot couldn't be read`;
      console.log(`    (${what}: ${Math.round(m.blackSquares * 100)}% of the squares black, ${Math.round(m.even * 100)}% with nothing on them)`);
      return m.blackSquares > 0.1 ? `${what}: black squares on ${Math.round(m.blackSquares * 100)}% of the map` : m.even > 0.6 ? `${what}: nothing drawn on ${Math.round(m.even * 100)}% of the map` : "";
    };
    await step("Skiing opens", async () => { const r = await pick("ski"); await closeAll(); await sleep(20000); return r; });
    for (const p of PLACES) {
      const [s, w, n, e] = p.box, lat = (s + n) / 2, lng = (w + e) / 2;
      await step(`${p.name}: the saved map, from above`, async () => { await go(lat, lng, 14); return fromAbove(() => there(p.name)); });
      await step(`${p.name}: past the saved edge and back`, async () => {
        await go(lat, e + 0.012, 14); const r = await fromAbove(() => there("at the edge")); if (r) return r;
        await go(lat, e + 0.2, 14); await go(lat, lng, 14); return fromAbove(() => there("back inside"));
      });
      await step(`${p.name}: 3D`, async () => (await open3d()) || (await drawn(p.name)) || (await there(p.name)));
      await close3d(); await closeAll();
    }
    // The page's own flat map, from its own saved files (Skiing's is the phone's map).
    if (!ios) await step("Whistler in Hiking: the saved flat map", async () => { const r = await pick("hike"); if (r) return r; await closeAll(); await go(50.11, -122.955, 14); return there("Hiking"); });
  } finally { signal(true); cut = false; await sleep(6000); }
}
function finish() {
  const bad = steps.filter((s) => !s.ok);
  const md = `## ${ios ? "iPhone" : "Android"} tough conditions: ${bad.length ? `**${bad.length} problem(s)**` : "all passed"} in ${steps.length} steps\n\n| Condition | Step | Result |\n|---|---|---|\n`
    + steps.map((s) => `| ${s.cond} | ${s.name} | ${s.ok ? "✓" : "✗ " + s.problems.join(" · ").replace(/\|/g, "\\|")} |`).join("\n") + "\n";
  writeFileSync(join(OUT, "summary.md"), md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  console.log(md);
  process.exit(bad.length ? 1 : 0);
}
(async () => {
  phone.launch();
  for (let i = 0; i < 4 && !(await pageUp(i ? 60000 : 120000)); i++) { console.log("  (the app's page didn't answer: opening it again)"); phone.kill(); await sleep(2000); phone.launch(); }
  // As alex's devices: native 3D (tf-admin), the welcome done, the Today card not opening by itself.
  await jsq(`(() => { localStorage.setItem("tf-admin", "1"); localStorage.setItem("tf:welcomed", "true"); localStorage.setItem("tf:todayAuto", "false"); localStorage.setItem("tf:appUpdateSeen", "99999:" + Date.now()); localStorage.setItem("tf:lang", "en"); location.reload(); })()`);
  await sleep(4000); await pageUp();
  await jsq(`(() => { const b = document.querySelector("dialog.tf-terms [data-terms=ok]"); if (b) b.click(); })()`);
  await closeAll();

  // Where the page starts on the screen, read now: no native map is under it yet to take the finger.
  if (!ios) { const m = await jsq("({ ih: innerHeight, dpr: devicePixelRatio })"); if (m) await remeasure(m.ih, m.dpr); console.log(`  (the page starts ${topPx} dots down)`); }

  if (process.env.ONLY === "saved") { await savedMap(); finish(); }

  // A failure seen now and then, looked for on purpose (conditions.yml, "repeat"): only native 3D in Skiing, over and over.
  const REPEAT = ios ? 0 : +process.env.REPEAT || 0;
  if (REPEAT) {
    cond = "Again: dark mode"; await darkSwitch(true);
    for (let i = 1; i <= REPEAT; i++) {
      for (const sp of SPORTS.filter((x) => x !== "ski")) { await pick(sp); await jsq("window.tfTodayOpen && window.tfTodayOpen()"); await sleep(3000); await closeAll(); }
      await step(`${i}: Skiing: native 3D draws`, async () => { await pick("ski"); return (await open3d()) || (await drawn("dark mode")); });
      await close3d(); await restart();
    }
    cond = "Again: no signal"; tryp("adb shell cmd connectivity airplane-mode enable"); await sleep(6000);
    for (let i = 1; i <= REPEAT; i++) {
      await pick("hike"); await closeAll();
      await step(`${i}: Skiing: native 3D with no signal`, async () => { await pick("ski"); return (await open3d()) || (await drawn("no signal")); });
      await close3d();
    }
    process.exit(steps.some((s) => !s.ok) ? 1 : 0);
  }

  // A simulator that has just started can't draw yet: on 12-29 its own screenshot gave nothing in 30 s in the first
  // step, then the page's map got no graphics ("Program failed to link: null", "sport is null" in MTB). The steps start
  // once two screenshots in a row come back within 10 s (3 minutes at most, then they run anyway and say so).
  if (ios) {
    const t0 = Date.now(), f = join(OUT, "warm-up.png");
    let good = 0;
    while (good < 2 && Date.now() - t0 < 180000) {
      tryp(`rm -f "${f}"; xcrun simctl io booted screenshot "${f}"`, 10000);
      let size = 0; try { size = readFileSync(f).length; } catch {}
      if (size > 10000) good++; else { good = 0; await sleep(3000); }
    }
    tryp(`rm -f "${f}"`);
    console.log(good < 2 ? "  (the simulator still can't take a picture of its screen after 3 minutes)" : `  (the simulator draws, ${Math.round((Date.now() - t0) / 1000)} s)`);
  }

  // Turned sideways: stays upright.
  cond = "Turned sideways";
  await step("the app stays upright", async () => {
    if (ios) {
      const plist = readFileSync(join(root, "ios-app/ios/App/App/Info.plist"), "utf8");
      const o = (plist.match(/<key>UISupportedInterfaceOrientations<\/key>\s*<array>([\s\S]*?)<\/array>/) || [])[1] || "";
      return /Landscape/.test(o) ? "Info.plist still allows sideways (UISupportedInterfaceOrientations)" : "";
    }
    tryp("adb shell settings put system accelerometer_rotation 0"); tryp("adb shell settings put system user_rotation 1");
    await sleep(4000);
    const s = await jsq("({ w: innerWidth, h: innerHeight })", {});
    tryp("adb shell settings put system user_rotation 0");
    return s.w > s.h ? `the app turned sideways (${s.w} x ${s.h})` : "";
  });

  // Dark mode.
  cond = "Dark mode";
  await darkSwitch(true);
  for (const sp of SPORTS) {
    await step(`${NAMES[sp]}: readable`, async () => {
      const r = await pick(sp); if (r) return r;
      await jsq("window.tfTodayOpen && window.tfTodayOpen()"); await sleep(5000);
      const low = await jsq(FAINT, []);
      return low && low.length ? `text too faint to read: ${low.join(", ")}` : "";
    });
    await closeAll();
  }
  await step("Skiing: native 3D draws", async () => { await pick("ski"); return (await open3d()) || (await drawn("dark mode")); });
  await close3d();
  await darkSwitch(false);

  // Big text.
  cond = "Big text";
  for (const size of ios ? ["accessibility-extra-extra-extra-large"] : ["1.3", "2.0"]) {
    phone.text(size); await restart();
    for (const sp of SPORTS) {
      await step(`${size}: ${NAMES[sp]} fits`, async () => {
        const r = await pick(sp); if (r) return r;
        const bad = [];
        const fit = await jsq(FIT, []); if (fit && fit.length) bad.push(`map: ${fit.join(", ")}`);
        const tabs = await jsq(`[...document.querySelectorAll("#tabbar button[data-nav]")].filter((b) => b.offsetParent).map((b) => b.dataset.nav)`, []);
        for (const t of (tabs || []).filter((t) => t !== "map")) {
          await click(`#tabbar [data-nav=${t}]`); await sleep(1500);
          const f = await jsq(FIT, []); if (f && f.length) bad.push(`tab ${t}: ${f.join(", ")}`);
          const w = await jsq("document.documentElement.scrollWidth - innerWidth", 0); if (w > 2) bad.push(`tab ${t}: ${w} px wider than the screen`);
          await closeAll(); await sleep(500);
        }
        return bad.join(" · ");
      });
    }
  }
  phone.text(null); await restart();

  // Background and back, and the phone's low memory warning, with native 3D open.
  cond = "Background, memory";
  for (const sp of ["ski", "mtb"]) {
    await step(`${NAMES[sp]}: native 3D opens`, async () => { const r = await pick(sp); return r || (await open3d()) || (await drawn("open")); });
    await step(`${NAMES[sp]}: away 20 s and back`, async () => {
      phone.home(); await sleep(20000); phone.launch(); await sleep(6000);
      return await drawn("back from the background");
    });
    await step(`${NAMES[sp]}: low memory warning`, async () => { phone.memory(); await sleep(8000); return await drawn("after the low memory warning"); });
    await step(`${NAMES[sp]}: low memory in the background, then back`, async () => {
      phone.home(); await sleep(3000); phone.memory(); await sleep(10000); phone.launch(); await sleep(8000);
      return await drawn("back after low memory");
    });
    await close3d(); await closeAll();
  }

  // No signal.
  cond = "No signal";
  if (!ios) {
    tryp("adb shell cmd connectivity airplane-mode enable"); await sleep(6000);
    await step("airplane mode: the page knows", async () => ((await jsq("navigator.onLine", true)) ? "navigator.onLine is still true in airplane mode" : ""));
    for (const sp of ["ski", "hike"]) {
      await step(`${NAMES[sp]}: Today card says no signal`, async () => {
        const r = await pick(sp); if (r) return r;
        // Read again now (numbers read in the last 20 minutes are otherwise kept, which is fine), with no signal.
        await jsq(`(window.tfTodayOpen && window.tfTodayOpen(), window.tfTodaySport && window.tfTodaySport.fill("${sp}"))`); await sleep(25000);
        const t = await jsq(`(document.querySelector(".tdy.open[data-sp=${sp}]") || {}).innerText || ""`, "");
        if (/Checking today's weather…|Loading…/.test(t)) return "still waiting after 25 s";
        return /No signal|Saved forecast, read[^]*no signal/.test(t) ? "" : `no word of the missing signal: "${t.slice(0, 100)}"`;
      });
      await closeAll();
    }
    await step("Skiing: native 3D with no signal", async () => { await pick("ski"); return (await open3d()) || (await drawn("no signal")); });
    await close3d();
    tryp("adb shell cmd connectivity airplane-mode disable"); await sleep(8000);
  } else {
    // The iPhone simulator has no airplane mode: the map servers stop answering instead (the Mac's firewall).
    const hosts = ["tiles.openfreemap.org", "tiles.mapterhorn.com", "api.open-meteo.com", "api.avalanche.ca", "server.arcgisonline.com", "ibasemaps-api.arcgis.com"];
    const ips = [...new Set(hosts.flatMap((h) => tryp(`dig +short ${h} A`).split("\n").filter((x) => /^\d+\.\d+\.\d+\.\d+$/.test(x.trim())).map((x) => x.trim())))];
    const blocked = ips.length && tryp(`echo "block drop out quick proto { tcp udp } to { ${ips.join(" ")} }" | sudo pfctl -a com.apple/tfconditions -f - 2>&1; sudo pfctl -E 2>&1; echo ok`).includes("ok");
    if (blocked) {
      try {
        await step("Skiing: native 3D with the map servers silent", async () => { await pick("ski"); return (await open3d()) || (await drawn("map servers silent")); }, 15000);
        await close3d();
        await step("Hiking: Today card ends with words", async () => {
          await pick("hike"); await jsq("window.tfTodayOpen && window.tfTodayOpen()"); await sleep(40000);
          const t = await jsq(`(document.querySelector(".tdy.open") || {}).innerText || ""`, "");
          return /Checking today's weather…|Loading…/.test(t) ? "still waiting after 40 s" : "";
        });
        await closeAll();
      } finally { tryp("sudo pfctl -a com.apple/tfconditions -F all"); }   // the servers answer again, whatever happened
    } else console.log("- No signal: the firewall couldn't be set here, skipped");
  }

  // Location off.
  cond = "Location off";
  // Android: "Don't allow" kept (user-fixed), as after a person said no twice: no system question over the app.
  noLoc = true;
  ios ? tryp(`xcrun simctl privacy booted revoke location ${APP}`) : ["ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION"].forEach((p) => { tryp(`adb shell pm revoke ${APP} android.permission.${p}`); tryp(`adb shell pm set-permission-flags ${APP} android.permission.${p} user-fixed`); });
  await restart();
  await step("My location says so", async () => {
    // 14 s: the app says "Still finding your location..." after 12 s when the phone never answers.
    // Read each second, not once at the end: the words show for a few seconds only, and came and went before the 14th
    // second (PR 1467, 2026-12-22: the same code passed, then failed).
    await pick("mtb"); await click("#locate");
    for (let i = 0; i < 16; i++) {
      await sleep(1000);
      // The phone's own question may show first: answered "Don't allow" is the same as off; its words are checked after.
      if (/Location wasn't shared|Allow location|location is off|Couldn't get your location/i.test(await jsq("document.body.innerText", ""))) return "";
    }
    return "no words saying location is off";
  });
  noLoc = false;
  ios ? tryp(`xcrun simctl privacy booted grant location-always ${APP}`) : ["ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION"].forEach((p) => { tryp(`adb shell pm clear-permission-flags ${APP} android.permission.${p} user-fixed`); tryp(`adb shell pm grant ${APP} android.permission.${p}`); });

  // First open with no connection: the app's own page, then the app by itself once the connection is back.
  cond = "First open, no connection";
  phone.kill(); await sleep(1500);
  down = true;
  phone.launch(); await sleep(15000);
  await step("the app's \"No connection\" page", async () => ((await alive()) ? "" : "the app closed"), 500);
  down = false;
  await step("connection back: the app opens by itself", async () => ((await pageUp(60000)) ? "" : "still not open 60 s after the connection came back"));

  await savedMap();   // last: from here the page has its offline helper
  finish();
})().catch((e) => { if (cut) signal(true); console.log("✗ stopped: " + (e.stack || e)); process.exit(1); });
