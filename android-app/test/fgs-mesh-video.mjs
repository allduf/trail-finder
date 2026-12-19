// The video Google Play asks for in the foreground service declaration (FOREGROUND_SERVICE_CONNECTED_DEVICE): the real
// app on the phone simulator, Group with no signal started by hand from Ride, the app's note and Android's Bluetooth
// question, the "Riding together" notification, the app put away while sharing keeps running, back in the app and
// Stop sharing. Recorded with screenrecord into shots/fgs-mesh-video.mp4, with the time of each step in
// shots/fgs-mesh-video-steps.json (for captions). Run by test/phone-check.sh after the phone check; a failure here
// never fails the check.
import { execSync, spawn } from "node:child_process";
import { writeFileSync } from "node:fs";

const APP = "com.allduf.trailfinder";
const sh = (c) => execSync(c, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const adb = (c) => sh(`adb ${c}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function page() {
  for (let i = 0; i < 30; i++) {
    try {
      const sock = (adb("shell cat /proc/net/unix").match(/@(webview_devtools_remote_\d+)/) || [])[1];
      if (sock) {
        try { adb("forward --remove tcp:9222"); } catch {}
        adb(`forward tcp:9222 localabstract:${sock}`);
        const list = await (await fetch("http://127.0.0.1:9222/json")).json();
        const p = list.find((x) => x.type === "page" && /10\.0\.2\.2/.test(x.url) && !/offline/.test(x.url));
        if (p) return p;
      }
    } catch {}
    await sleep(2000);
  }
  throw new Error("the app's web page never showed up");
}
let ws, seq = 0;
const waiting = new Map();
async function connect() {
  const p = await page();
  ws = new WebSocket(p.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && waiting.has(d.id)) { waiting.get(d.id)(d); waiting.delete(d.id); } };
}
async function js(expr) {
  const id = ++seq;
  const res = await new Promise((r) => { waiting.set(id, r); ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression: expr, awaitPromise: true, returnByValue: true } })); });
  return res.result && res.result.result && res.result.result.value;
}

// A real finger tap (shown by "show touches") on the element's middle: the page's CSS pixels to screen pixels, using
// where the web view sits on the screen (the page's own size against the screen's).
async function tap(selector, what) {
  const r = await js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; e.scrollIntoView({ block: "nearest" });
    const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, dpr: devicePixelRatio, w: innerWidth, h: innerHeight }; })()`);
  if (!r) { console.log(`(no ${what} on the page)`); return false; }
  console.log(`${what}: css ${r.x.toFixed(0)},${r.y.toFixed(0)} page ${r.w}x${r.h} dpr ${r.dpr}`);
  const size = adb("shell wm size").match(/(\d+)x(\d+)\s*$/m);
  const W = +size[1], H = +size[2];
  const viewH = r.h * r.dpr;
  // The web view is below the status bar and above the gesture bar; it fills the width.
  const nav = 63, top = Math.max(0, Math.round(H - nav - viewH));
  const x = Math.round(r.x * (W / r.w)), y = Math.round(top + r.y * r.dpr);
  console.log(`tap ${what} at ${x},${y}`);
  adb(`shell input tap ${x} ${y}`);
  await sleep(400);
  return true;
}


// Taps a button the Android system shows (the Bluetooth permission popup), found by its words on screen.
function tapSystem(words) {
  try {
    adb("shell uiautomator dump /sdcard/ui.xml");
    const xml = adb("shell cat /sdcard/ui.xml");
    for (const w of words) {
      const m = xml.match(new RegExp(`text="${w}"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`, "i"));
      if (m) { adb(`shell input tap ${(+m[1] + +m[3]) >> 1} ${(+m[2] + +m[4]) >> 1}`); console.log(`tapped system "${w}"`); return true; }
    }
  } catch (e) { console.log(`(system tap: ${e.message})`); }
  return false;
}

(async () => {
  sh("mkdir -p shots");
  try { adb("shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS"); } catch {}
  adb("shell settings put system show_touches 1");
  try { adb("shell svc bluetooth enable"); } catch {}
  try { adb("shell cmd bluetooth_manager enable"); } catch {}
  // Bluetooth not asked yet, so the video shows the app's note and Android's own question
  for (const p of ["BLUETOOTH_SCAN", "BLUETOOTH_CONNECT", "BLUETOOTH_ADVERTISE"]) { try { adb(`shell pm revoke ${APP} android.permission.${p}`); } catch {} }
  adb(`shell am force-stop ${APP}`);
  adb("emu geo fix -122.9574 50.1163 680");
  adb(`shell monkey -p ${APP} -c android.intent.category.LAUNCHER 1`);
  await sleep(15000);
  await connect();
  await js(`(() => { const b = [...document.querySelectorAll("button")].find((x) => /^\\s*I agree\\s*$/.test(x.textContent) && x.offsetParent); if (b) b.click(); })()`);
  await js(`document.querySelectorAll("dialog[open]").forEach((d) => d.close())`);
  await js(`(() => { try { localStorage.setItem("tf:liveName", JSON.stringify("Sam")); localStorage.removeItem("tf:nearby"); } catch {}
    const s = document.getElementById("sport"); if (s && s.value !== "moto") { s.value = "moto"; s.dispatchEvent(new Event("change", { bubbles: true })); } })()`);
  try { adb("shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS"); } catch {}
  await sleep(5000);
  console.log("bluetooth:", JSON.stringify(await js(`Capacitor.nativePromise("TrailMesh", "status").catch((e) => String(e))`)));

  const rec = spawn("adb", ["shell", "screenrecord", "--size", "720x1600", "--bit-rate", "8000000", "--time-limit", "120", "/sdcard/fgs-mesh.mp4"], { stdio: "ignore" });
  const t0 = Date.now();
  const steps = [];
  const step = (text) => { steps.push({ t: (Date.now() - t0) / 1000, text }); console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s ${text}`); };
  await sleep(1500);

  step("The user opens Ride and taps Group with no signal");
  await sleep(2000);
  await tap('#tabbar [data-nav="ride"]', "Ride tab");
  await sleep(1500);
  if (!(await js(`(() => { const b = document.querySelector('[data-hub="nearby"]'); return !!(b && b.offsetParent); })()`))) { console.log("(Ride tab tap missed: clicking)"); await js(`document.querySelector('#tabbar [data-nav="ride"]').click()`); await sleep(1200); }
  await tap('[data-hub="nearby"]', "Group with no signal");
  await sleep(1500);
  if (!(await js(`!!document.querySelector("dialog.nb[open]")`))) { console.log("(card tap missed: opening)"); await js(`window.tfNearby && tfNearby.open()`); }
  await sleep(2500);

  step("The user taps Start a group ride");
  await tap('dialog.nb [data-a="lead"]', "Start a group ride");
  await sleep(2000);
  if (await js(`!!document.querySelector("dialog.nb-ask[open]")`)) {
    step("The app says why it needs Bluetooth, then Android asks");
    await sleep(3500);
    await tap('dialog.nb-ask [data-a="ok"]', "Continue");
    await sleep(2500);
  }
  if (!tapSystem(["Allow", "ALLOW", "Autoriser"])) await sleep(1000);
  await sleep(3000);
  step("Sharing is on: the group's phones swap locations over Bluetooth");
  await sleep(5000);

  step("A notification shows while sharing with the group runs");
  adb("shell cmd statusbar expand-notifications");
  await sleep(5000);
  adb("shell cmd statusbar collapse");
  await sleep(800);

  step("The app is put away: sharing keeps running in the foreground service");
  adb("shell input keyevent KEYCODE_HOME");
  await sleep(4000);
  adb("shell cmd statusbar expand-notifications");
  await sleep(5000);
  adb("shell cmd statusbar collapse");
  await sleep(600);

  step("Back in the app, the user taps Stop sharing: Bluetooth and the notification stop");
  adb(`shell monkey -p ${APP} -c android.intent.category.LAUNCHER 1`);
  await sleep(3000);
  if (!(await js(`!!document.querySelector("dialog.nb[open]")`))) await js(`window.tfNearby && tfNearby.open()`);
  await sleep(1500);
  await tap('dialog.nb [data-a="stop"]', "Stop sharing");
  await sleep(2500);
  adb("shell cmd statusbar expand-notifications");
  await sleep(3500);
  adb("shell cmd statusbar collapse");
  await sleep(1500);
  step("end");
  console.log("after:", JSON.stringify(await js(`Capacitor.nativePromise("TrailMesh", "status").catch((e) => String(e))`)));

  try { adb("shell pkill -INT screenrecord"); } catch {}
  await new Promise((r) => { rec.on("exit", r); setTimeout(r, 8000); });
  await sleep(1500);
  adb("pull /sdcard/fgs-mesh.mp4 shots/fgs-mesh-video.mp4");
  writeFileSync("shots/fgs-mesh-video-steps.json", JSON.stringify(steps, null, 1));
  console.log("video saved: shots/fgs-mesh-video.mp4");
  ws.close();
  process.exit(0);
})().catch((e) => { console.log(`(no video: ${e.stack || e})`); process.exit(0); });
