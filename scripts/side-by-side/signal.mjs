// Signal test (alex 2026-12-01: "Check for all the type of signal", "All the signals that tester could use", Low Power
// Mode too). That day alex's iPhone opened Skiing on a white map on LTE: the phone's own map said it had drawn while its
// photos had failed to download, and the page hid its flat map (PR #1105). Run by .github/workflows/signal.yml through
// run.mjs (WALK=signal), on an iPhone simulator and an Android simulator: the app is opened cold in Skiing (the one map
// under the page, as alex's phone opens) on every kind of connection a tester can be on, each with and without power
// saving, and watched for 30 s. Fails on: a black map, a blank map while the phone's own map is shown under the page
// (the white map alex saw), a crash, the web 3D map, or (on a connection that works) no map at all after 30 s.
//
// How each connection is made (stand-ins, said so in the summary):
// - iPhone simulator: it uses the Mac's network, so the Mac's own packet shaper (pf + dummynet) slows, drops or blocks
//   the Mac's network interface. The app's page comes from this runner (localhost), which is never slowed: as on a
//   phone, where the app's own files are already saved on it. Low Power Mode: the app's own stand-in (TF_TEST_LOW_POWER).
// - Android simulator: its own phone network settings (adb emu network speed / delay), airplane mode, Wi-Fi off and on,
//   and a proxy that never answers for "Wi-Fi with no internet". Battery Saver: the real one.
// What the app itself measured (a small download timed in the page) is written next to each result.
// The iPhone runner's own link to GitHub goes through the same interface: cut for up to ~45 s per "no service" open,
// which the runner rides out (it reconnects); a lost runner shows as a cancelled job, not a failed test.
import { readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { middle, memNow } from "./low-power.mjs";

// kbit/s down, delay in ms each way, packet loss 0-1; android: emulator speed and delay names.
const NETS = [
  { id: "wifi", name: "Wi-Fi", ios: null, android: { speed: "full", delay: "none" } },
  // alex's iPhone, 2026-12-02 11:44 AM (video): Skiing opened fine, the app was closed 5 s later and opened again within
  // 2 s, and the second open showed plain white over the phone's map until another sport was picked.
  { id: "reopen", name: "Closed and opened again quickly (Wi-Fi)", ios: null, android: { speed: "full", delay: "none" }, reopen: true },
  { id: "reopen-lte", name: "Closed and opened again quickly (LTE)", ios: { bw: 10000, delay: 50 }, android: { speed: "hsdpa", delay: "umts" }, reopen: true },
  // A new iPhone's first Skiing map took 17 s on a real iPhone (2026-12-24): iOS asked "Allow to use your location?" while it
  // opened, and MapLibre stops drawing under a question. This test's simulator has location allowed, so it never asked:
  // the app's own stand-in (TF_TEST_QUESTION) says the same to MapLibre as each map opens, and nobody answers.
  { id: "question", name: "An iPhone question over the app while it opens (Wi-Fi)", ios: null, android: null, question: true },
  { id: "5g", name: "5G", ios: { bw: 100000, delay: 15 }, android: { speed: "lte", delay: "none" } },
  { id: "lte", name: "LTE", ios: { bw: 10000, delay: 50 }, android: { speed: "hsdpa", delay: "umts" } },
  { id: "roaming", name: "Roaming (LTE, far network)", ios: { bw: 5000, delay: 250 }, android: { speed: "hsdpa", delay: "gprs" } },
  { id: "3g", name: "3G", ios: { bw: 1000, delay: 150, plr: 0.01 }, android: { speed: "umts", delay: "umts" } },
  { id: "edge", name: "Weak signal (Edge, one bar)", ios: { bw: 200, delay: 400, plr: 0.03 }, android: { speed: "edge", delay: "edge" } },
  { id: "veryslow", name: "Very slow (GPRS)", ios: { bw: 40, delay: 800, plr: 0.06 }, android: { speed: "gsm", delay: "gprs" } },
  { id: "dropping", name: "Signal dropping in and out", ios: { bw: 5000, delay: 80 }, android: { speed: "hsdpa", delay: "umts" }, flap: true },
  { id: "switch", name: "Switching between Wi-Fi and cell", ios: null, android: { speed: "hsdpa", delay: "umts" }, switch: true },
  { id: "cabin", name: "Wi-Fi with no internet (a cabin router)", ios: { hang: true }, android: { hang: true }, noNet: true },
  { id: "offline", name: "No service (also satellite texting only, data roaming off)", ios: { block: true }, android: { airplane: true }, noNet: true },
];

// Every open of one phone, in the order they run: each connection without power saving, then each with it.
// In parts (2027-01-02, alex: "what we could do to make our work better and faster"): in one piece the iPhone half took
// about 40 min and the Android half up to 54, each on one machine, and every app change waited for it. TEST_PART "2/4"
// = the second quarter of that list; signal.yml starts every part side by side, and `node scripts/side-by-side/signal.mjs
// --check` (its first step) fails when an open would run in no part or in two. Without TEST_PART: all of them, as before.
export function opensFor(platform, only = [], part = "") {
  const ios = platform === "ios";
  const nets = only.length ? NETS.filter((n) => only.includes(n.id)) : NETS;
  const all = [];
  for (const power of [false, true]) for (const n of nets) {
    if (n.question && (!ios || power)) continue;   // iPhone only, once: Android draws on under a question
    all.push({ n, power });
  }
  const m = /^(\d+)\/(\d+)$/.exec(part || "");
  if (!m) return all;
  const k = +m[1], of = +m[2];
  if (!(k >= 1 && k <= of)) throw new Error(`TEST_PART ${part}: no such part`);
  return all.filter((_, i) => Math.floor((i * of) / all.length) === k - 1);
}

export async function signalWalk(h) {
  const { PLATFORM, NAMES, OUT, jsq, phone, pageUp, closeAll, closeNative, sleep, tryp, click } = h;
  const ios = PLATFORM === "ios";
  const results = [];
  const only = (process.env.NETS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const PART = process.env.TEST_PART || "";
  const opens = opensFor(PLATFORM, only, PART);
  const partName = /^\d+\/\d+$/.test(PART) ? `, part ${PART.replace("/", " of ")}` : "";

  // ---------- the connection ----------
  const IF = ios ? (tryp("route -n get default | awk '/interface:/{print $2}'").trim() || "en0") : "";
  // The runner's own link to GitHub goes through the same interface: blocking it got the job cancelled twice
  // (2026-12-02, during "no service"). GitHub's own addresses (api.github.com/meta) and name lookups always pass.
  let GH = "";
  if (ios) {
    try {
      const meta = JSON.parse(tryp("curl -s --max-time 20 https://api.github.com/meta") || "{}");
      const ghNets = [...new Set(Object.values(meta).filter(Array.isArray).flat().filter((x) => typeof x === "string" && /^\d+\.\d+\.\d+\.\d+\/\d+$/.test(x)))];
      if (ghNets.length) { writeFileSync(join(OUT, "gh-nets.txt"), ghNets.join("\n") + "\n"); GH = join(OUT, "gh-nets.txt"); }
      console.log(`GitHub addresses kept out of the slowed connection: ${ghNets.length}`);
    } catch (e) { console.log(`GitHub addresses not read: ${e.message}`); }
  }
  const keep = () => [...(GH ? [`table <gh> persist file "${GH}"`, `pass quick on ${IF} from any to <gh>`, `pass quick on ${IF} from <gh> to any`] : []),
    `pass quick on ${IF} proto { tcp, udp } from any to any port 53`, `pass quick on ${IF} proto { tcp, udp } from any port 53 to any`];
  const pf = (rules) => tryp(`printf '%s\\n' ${[...keep(), ...rules].map((r) => JSON.stringify(r)).join(" ")} | sudo pfctl -q -f - 2>&1; sudo pfctl -q -E 2>&1 || true`);
  const iosNet = (c) => {
    tryp("sudo dnctl -q flush 2>/dev/null || true");
    if (!c) { tryp("sudo pfctl -q -f /etc/pf.conf 2>&1 || true"); return; }
    if (c.block) return pf([`block return quick on ${IF} all`]);           // no network: everything fails at once
    if (c.hang) return pf([`block drop quick on ${IF} all`]);              // connected, nothing answers
    const p = `bw ${c.bw}Kbit/s delay ${c.delay}${c.plr ? ` plr ${c.plr}` : ""}`;
    tryp(`sudo dnctl pipe 1 config ${p}; sudo dnctl pipe 2 config ${p}`);
    pf([`dummynet in quick on ${IF} all pipe 1`, `dummynet out quick on ${IF} all pipe 2`]);
  };
  const adb = (c) => tryp(`adb ${c}`);
  const androidNet = (c) => {
    adb("shell settings put global http_proxy :0");
    adb("shell cmd connectivity airplane-mode disable");
    adb("shell svc wifi enable"); adb("shell svc data enable");
    if (c.airplane) { adb("shell cmd connectivity airplane-mode enable"); return; }
    if (c.hang) {   // Wi-Fi on, but every request goes to an address that never answers (the page's own site is excluded)
      adb("shell settings put global global_http_proxy_exclusion_list localhost,127.0.0.1");
      adb("shell settings put global http_proxy 10.255.255.1:3128");
      return;
    }
    adb(`emu network speed ${c.speed}`); adb(`emu network delay ${c.delay}`);
    // The simulator's speed settings act on its phone network only: Wi-Fi off, so the app goes through it (first
    // Signal test run, 2026-12-02: with Wi-Fi on, "GPRS" downloaded as fast as Wi-Fi).
    if (c.speed !== "full") adb("shell svc wifi disable");
  };
  const setNet = (n) => (ios ? iosNet(n.ios) : androidNet(n.android));
  const clearNet = () => (ios ? iosNet(null) : androidNet({ speed: "full", delay: "none" }));
  // Changes while the app opens: the signal going and coming (every 4 s), or Wi-Fi to cell and back.
  let timer = null, flip = false;
  const startChanges = (n) => {
    if (n.flap) timer = setInterval(() => { flip = !flip; if (ios) (flip ? iosNet({ block: true }) : iosNet(n.ios)); else adb(`shell cmd connectivity airplane-mode ${flip ? "enable" : "disable"}`); }, 4000);
    if (n.switch) timer = setInterval(() => { flip = !flip; if (ios) iosNet(flip ? { bw: 8000, delay: 60 } : null); else adb(`shell svc wifi ${flip ? "disable" : "enable"}`); }, 6000);
  };
  const stopChanges = () => { if (timer) clearInterval(timer); timer = null; flip = false; };

  // What the app gets: a small download timed in the page (no-cors: only the time counts).
  const SPEED = `(async () => { const t = performance.now(), c = new AbortController(), k = setTimeout(() => c.abort(), 15000);
    try { await fetch("https://trailfinderapp.ca/data/photo-backup.json?sig=" + Date.now(), { mode: "no-cors", cache: "no-store", signal: c.signal }); return Math.round(performance.now() - t); }
    catch { return -1; } finally { clearTimeout(k); } })()`;
  const STATE = `({ under: document.documentElement.classList.contains("tf-under"), native: !!(window.tfNative && window.tfNative.isOpen && window.tfNative.isOpen()),
    web3d: !!document.querySelector("#map.is3d, .is3d"), sport: (document.getElementById("sport") || {}).value || "", base: (document.getElementById("basemap") || {}).value || "",
    toasts: window.__toasts || [] })`;
  const RECORD = `(() => { if (!window.tfToast || window.tfToast.__rec) return; const t = window.tfToast; window.__toasts = window.__toasts || [];
    const r = function (m, ...a) { window.__toasts.push(String(m)); return t.call(this, m, ...a); }; r.__rec = true; window.tfToast = r; })()`;
  // A screenshot's middle: black, blank (one pale even colour: the Winter map's background, or a flat map with no
  // pictures yet) or a map.
  const look = (name) => {
    const f = join(OUT, "shots", `signal-${name}.png`);
    phone.shot(f);
    try { const m = middle(f); return { ...m, kind: m.black ? "black" : m.sd < 7 && m.mean > 170 ? "blank" : "map" }; } catch (e) { return { kind: "?", error: String(e.message || e) }; }
  };

  // ---------- once, on Wi-Fi: Skiing, as a tester who has used the app before (its saved files, the Winter lists) ----------
  clearNet();
  phone.test = {};
  phone.kill(); await sleep(2000); phone.launch(); await pageUp(120000);
  await jsq(`(() => { localStorage.setItem("tf:appUpdateSeen", "99999:" + Date.now()); const b = document.querySelector("dialog.tf-terms [data-terms=ok]"); if (b) b.click(); })()`);   // no new-build card (app-update.js)
  await closeAll("start");
  if (await jsq(`document.getElementById("sport").value`, "") !== "ski") {
    await click("#sportMapBtn"); await sleep(700); await click("#sportMenu [data-sport=ski]");
  }
  await sleep(20000);
  console.log(`Warm-up on Wi-Fi: ${JSON.stringify(await jsq(STATE, {}))}`);

  const save = () => { try { writeFileSync(join(OUT, "signal.json"), JSON.stringify({ platform: PLATFORM, results }, null, 1)); } catch {} };
  try {
    // A part with nothing to open would pass without testing anything (only a run by hand with a few connections may).
    if (!opens.length && !only.length) throw new Error(`no open in this part (TEST_PART ${PART})`);
    let powerNow = null;
    {
      for (const { n, power } of opens) {
        // Unplugged first: Android turns Battery Saver off while charging (as low-power.mjs).
        if (!ios && power !== powerNow) { if (power) adb("shell dumpsys battery unplug"); adb(`shell settings put global low_power ${power ? 1 : 0}`); adb(`shell cmd power set-mode ${power ? 1 : 0}`); if (!power) adb("shell dumpsys battery reset"); }
        powerNow = power;
        const label = `${n.name}${power ? (ios ? ", Low Power Mode" : ", Battery Saver") : ""}`, tag = `${n.id}${power ? "-power" : ""}`;
        const problems = [], notes = [], seen = [];
        // Without GitHub's addresses kept out, cutting the Mac's connection cuts the runner's own link and the whole job
        // is cancelled (2026-12-02, twice): those two are left out then, and said so.
        if (ios && n.ios && (n.ios.block || n.ios.hang) && !GH) {
          results.push({ net: n.id, label, ok: true, skipped: true, problems, notes: ["not run here: the Mac's own link to GitHub can't be kept open"], seen });
          console.log(`- ${label}: not run (GitHub addresses not read)`); continue;
        }
        let mem = null, speed = null;
        try {
          if (await jsq(`window.tfNative && window.tfNative.isOpen && window.tfNative.isOpen()`, false)) await closeNative();
          phone.kill(); await sleep(1500);
          setNet(n);
          // A cold open in Skiing (the sport the app was left in), as alex's phone opened it.
          phone.test = { lowPower: ios && power, question: !!n.question };
          if (n.reopen) {   // closed once the phone's map is under the page (as in alex's video), opened again 1 s later
            phone.launch(); await pageUp(60000);
            for (let w = 0; w < 30 && !(await jsq(STATE, {})).under; w++) await sleep(500);
            await sleep(3000); phone.kill(); await sleep(1000);
          }
          phone.launch();
          // The app's own page is saved on a real phone (it opens with no signal); here it comes from this runner, and a
          // drop while it loads leaves the simulator's browser on its error page. So changes start once the page is up.
          // Slow to say "ready" (its data files come through the slowed connection here) is noted; a page that never
          // shows a map fails below.
          const up = await pageUp(60000);
          startChanges(n);
          await jsq(RECORD);
          const t0 = Date.now();
          let blankUnder = 0, black = 0, last = {};
          // A simulator that gave no picture at the last look (74 s for one, PR 1566, 2026-12-30) says nothing about the app:
          // looked at again, for 2 minutes at most. The map must still be there then.
          for (let i = 0; Date.now() - t0 < 30000 || (last.kind === "?" && Date.now() - t0 < 120000); i++) {
            await sleep(2500);
            await closeAll("signal");   // What's new, a tip: closed as a person would
            const s = await jsq(STATE, {}), l = look(`${PLATFORM}-${tag}-${String(i).padStart(2, "0")}`);
            last = { ...s, ...l };
            seen.push(`${Math.round((Date.now() - t0) / 1000)}s ${l.kind}${s.under ? " (phone's map)" : ""}`);
            if (s.web3d) problems.push("the web 3D map opened");
            // The white map alex saw: the page has hidden its flat map over a phone's map that shows nothing, 5 s or more.
            blankUnder = l.kind === "blank" && s.under ? blankUnder + 1 : 0;
            if (blankUnder === 2) problems.push(`a blank map shown as the phone's map (${Math.round((Date.now() - t0) / 1000)} s after opening)`);
            black = l.kind === "black" && Date.now() - t0 > 6000 ? black + 1 : 0;
            if (black === 2) problems.push(`a black map (${Math.round((Date.now() - t0) / 1000)} s after opening)`);
            const c = phone.crashed();
            if (c) { problems.push(`${c} (${Math.round((Date.now() - t0) / 1000)} s after opening)`); phone.launch(); await pageUp(60000); }
          }
          stopChanges();
          if (n.flap || n.switch) setNet(n);   // the test download on the connection itself, not where the last change left it
          speed = await jsq(SPEED, null);
          mem = memNow(ios, tryp);
          if (n.question) {
            const first = (await jsq(`window.tfNativeOpens || []`, []))[0];
            if (!first) problems.push("the phone's map was never asked for");
            else if (first.drawn !== true || first.ms > 10000) problems.push(`the first map stood still under the question (${first.ms} ms, ${first.drawn === true ? "drawn" : "not drawn"})`);
            else notes.push(`first map in ${first.ms} ms`);
          }
          if (!up) (seen.some((x) => / map/.test(x)) ? notes : problems).push("the app's page took over 60 s to say it was ready");
          if (last.sport && last.sport !== "ski") problems.push(`opened in ${NAMES[last.sport] || last.sport}, not Skiing`);
          // A connection that works must show a map after 30 s. With no data (or one that never answers) the app may
          // only have what it saved: noted, not failed, unless it's shown as the phone's map (above).
          if (last.kind !== "map") (n.noNet || n.id === "veryslow" ? notes : problems).push(`after 30 s: ${last.kind === "blank" ? "a blank map" : last.kind === "?" ? "the simulator gave no picture" : last.kind}${last.under ? " (phone's map)" : " (the page's flat map)"}`);
          const shown = (last.toasts || []).join(" | ");
          if (shown) notes.push(`notes shown: ${shown}`);
        } catch (e) { problems.push(String(e.message || e).split("\n")[0].slice(0, 200)); }
        stopChanges();
        clearNet();
        results.push({ net: n.id, label, ok: !problems.length, problems, notes, seen, speedMs: speed, memMB: mem });
        save();
        console.log(`${problems.length ? "✗" : "✓"} ${label}: ${seen.join(", ")}${speed != null ? ` · test download ${speed < 0 ? "failed" : speed + " ms"}` : ""}${mem ? ` · ${mem} MB` : ""}${problems.length ? "\n    " + problems.join("\n    ") : ""}${notes.length ? "\n    note: " + notes.join(" · ") : ""}`);
      }
    }
  } catch (e) {
    results.push({ net: "walk", label: "walk", ok: false, problems: ["stopped: " + String(e.message || e).slice(0, 200)], notes: [], seen: [] });
  } finally {
    stopChanges(); clearNet(); phone.test = {};
    if (!ios) { adb("shell settings put global low_power 0"); adb("shell dumpsys battery reset"); adb("shell settings put global http_proxy :0"); }
  }

  const bad = results.filter((r) => !r.ok);
  const md = `## Signal test, ${ios ? "iPhone" : "Android"}${partName}: ${bad.length ? `${bad.length} problem(s)` : "all good"} in ${results.filter((r) => !r.skipped).length} opens${results.some((r) => r.skipped) ? ` (${results.filter((r) => r.skipped).length} not run)` : ""}\n\n`
    + "Each line: the app opened cold in Skiing on that connection, watched for 30 s (what showed every 2.5 s: map, blank or black; \"phone's map\" = the phone's own map under the page).\n\n"
    + results.map((r) => `- ${r.skipped ? "–" : r.ok ? "✓" : "✗"} **${r.label}**${r.ok ? "" : ": " + r.problems.join(" · ")}${r.notes.length ? ` (note: ${r.notes.join(" · ")})` : ""}<br>${r.seen.join(", ")}${r.speedMs != null ? ` · test download ${r.speedMs < 0 ? "failed" : r.speedMs + " ms"}` : ""}${r.memMB ? ` · ${r.memMB} MB` : ""}`).join("\n")
    + `\n\n${ios ? "iPhone simulator: the connections are made by the Mac's packet shaper (the app's page itself comes from the runner and isn't slowed). Low Power Mode is the app's own stand-in; iOS's own slowdown is not simulated." : "Android simulator: its own phone network settings, airplane mode, Wi-Fi off and on, and a proxy that never answers for Wi-Fi with no internet. Battery Saver is the real one."}\n`;
  try { writeFileSync(join(OUT, "summary-signal.md"), md); } catch {}
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  console.log(md);
  return bad.length > 0;
}

// `node scripts/side-by-side/signal.mjs --check`: every open runs in exactly one part of signal.yml, and no part is empty.
if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv.includes("--check")) {
  const yml = readFileSync(new URL("../../.github/workflows/signal.yml", import.meta.url), "utf8");
  let bad = 0;
  const fail = (m) => { bad++; console.error("✗ " + m); };
  for (const [job, platform] of [["iphone", "ios"], ["android", "android"]]) {
    const block = (yml.split(new RegExp(`\\n  ${job}:\\n`))[1] || "").split(/\n  [a-z-]+:\n/)[0];
    const list = (/\n\s+part: \[([\d, ]+)\]/.exec(block) || [])[1], of = +(/TEST_PART: \$\{\{ matrix\.part \}\}\/(\d+)/.exec(block) || [])[1];
    const parts = (list || "").split(",").map((x) => +x.trim()).filter(Boolean);
    if (!of || parts.length !== of || parts.some((p, i) => p !== i + 1)) { fail(`signal.yml, job ${job}: its matrix (${list || "none"}) and its TEST_PART (of ${of || "?"}) don't start every part once`); continue; }
    const key = (o) => `${o.n.id}${o.power ? "-power" : ""}`, all = opensFor(platform).map(key), seen = [];
    for (const p of parts) {
      const mine = opensFor(platform, [], `${p}/${of}`).map(key);
      if (!mine.length) fail(`${job}, part ${p} of ${of}: nothing to open`);
      seen.push(...mine);
      console.log(`${job} ${p}/${of}: ${mine.length} opens (${mine.join(", ")})`);
    }
    if (seen.join() !== all.join()) fail(`${job}: the parts together (${seen.length}) are not every open once, in order (${all.length})`);
  }
  // A part that doesn't exist is an error, never an empty pass.
  try { opensFor("ios", [], "3/2"); fail("TEST_PART 3/2 was taken"); } catch {}
  if (opensFor("ios", ["wifi"], "").length !== 2 || opensFor("android", ["question"], "").length !== 0) fail("a run by hand with chosen connections changed");
  console.log(bad ? `${bad} problem(s)` : "✓ every open of the Signal test runs in exactly one part");
  process.exit(bad ? 1 : 0);
}
