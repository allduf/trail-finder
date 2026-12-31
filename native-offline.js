// Offline maps in the iPhone's native 3D map (alex 2026-11-20: every web feature in native 3D, and "i want everything
// to work smoothly when im not connected"). The page side of NativeOffline.swift (ios-app/plugins/TrailMap):
//   - what native 3D draws: whether there's signal, and the saved areas with their "✓ Saved: name" words, so with no
//     signal it shows the saved map and the green dashed squares, as the web 3D map does (offline.js);
//   - the iPhone's own copy of each area saved with "3D map too": the page's saved files are out of reach of the
//     native map, so it keeps its own (the same map, heights and Winter photos). It starts after the web save is done,
//     follows Try again and Delete, and carries on by itself with signal. Only on alex's devices for now (tf-admin,
//     like native 3D itself), and its line in the Offline maps list says how it's going.
// On the website and app builds without the TrailMap plugin, this file does nothing; nor in an Android build without its
// own offline copies yet (tfNative.draws("offline")).
(() => {
  "use strict";
  const C = window.Capacitor;
  if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;
  if (C.isPluginAvailable && !C.isPluginAvailable("TrailMap")) return;
  const TrailMap = C.registerPlugin ? C.registerPlugin("TrailMap") : (C.Plugins || {}).TrailMap;
  if (!TrailMap) return;
  const t = (s) => (window.tfLang && window.tfLang.t ? window.tfLang.t(s) : s);
  const load = () => { try { return JSON.parse(localStorage.getItem("tf-offline-areas")) || []; } catch { return []; } };
  // alex's devices, or every iPhone whose app build has native 3D for everything (native-map.js tfNative.full).
  const admin = () => { try { if (window.tfNative && window.tfNative.full && window.tfNative.full()) return true; return localStorage.getItem("tf-admin") === "1"; } catch { return false; } };

  // ---------- what native 3D draws ----------
  const drawData = () => JSON.stringify({
    online: navigator.onLine,
    noSignal: t(window.tfOfflineSay ? window.tfOfflineSay(true) : "No signal: the saved map"),   // offline.js
    areas: areasOut(load()),
  });
  // One name line per spot, as on the page (offline.js labels; offline test 2026-12-18: the same square saved in two
  // sports wrote both names on top of each other): the first area there carries every name, the others none (an empty
  // label draws no name in NativeOffline, iPhone and Android).
  function areasOut(list) {
    const first = new Map();
    for (const a of list) {
      const k = `${a.box[2].toFixed(3)},${((a.box[1] + a.box[3]) / 2).toFixed(3)}`, f = first.get(k);
      if (f) { if (!f.names.includes(a.name)) f.names.push(a.name); f.missing = f.missing || !!a.missing; } else first.set(k, { a, names: [a.name], missing: !!a.missing });
    }
    const lead = new Map([...first.values()].map((f) => [f.a, f]));
    return list.map((a) => { const f = lead.get(a); return { box: a.box, label: f ? `${f.missing ? "\u26A0\uFE0E" : "✓"} ${t("Saved")}: ${f.names.join(", ")}` : "" }; });
  }
  const N = () => window.tfNative;
  if (N() && N().addLayer) N().addLayer("offline", drawData);
  const redraw = () => { if (N() && N().send) N().send("offline"); };
  window.addEventListener("online", redraw);
  window.addEventListener("offline", redraw);
  window.addEventListener("tf:offline", redraw);
  window.addEventListener("tf:offsay", redraw);

  // ---------- the iPhone's own copy ----------
  let packs = {}, told = false, timer = 0, synced = false;
  // offline.js: has the phone its own copy of this area? true or false; null before the phone has said (just opened).
  window.tfOfflinePhoneHas = (id) => (!admin() || !TrailMap.offline || (N() && N().draws && !N().draws("offline")) ? false : told ? !!(packs[id] && packs[id].saved) : null);
  // Squares in Japan whose Winter photo is only the sharpened one (data/sharp-r2.json: Japan's ski mountains, no 10 m
  // photo under them): a copy saved below full detail kept no Winter photo there, so most Japan squares were grey with no
  // signal (Japan report N6, 2026-12-16). A Japan area over 1-40 of them (about 1.8 MB each) saves the sharpened photos too
  // ("sharp"). Canada keeps its rule (more sharpened lists there: the size would grow).
  // Never for a copy already made: a change of "sharp" makes the phone delete its copy and make it again, which with no
  // signal (the list comes from the saved site) would leave nothing. So only areas saved (or saved again) after this
  // started are decided, once (tf:offSharp), and with no list nothing is sent at all.
  let r2 = null;
  const r2Load = () => r2 || (r2 = fetch("data/sharp-r2.json", { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((a) => new Set(a.map(([x, y]) => x + "/" + y))).catch(() => { r2 = null; return null; }));
  const tx = (lon) => Math.floor(((lon + 180) / 360) * 2048);
  const ty = (lat) => { const r = (lat * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2048); };
  const onR2 = (set, b) => {
    if (!set || !set.size || !Array.isArray(b) || b.length !== 4) return false;
    if (!(b[0] > 24 && b[2] < 46.5 && b[1] > 122 && b[3] < 146.5)) return false;   // Japan only
    const x0 = tx(b[1]), x1 = tx(b[3]), y0 = ty(b[2]), y1 = ty(b[0]);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 2500) return false;
    let n = 0;
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) if (set.has(x + "/" + y)) n++;
    return n > 0 && n <= 40;
  };
  // kept: { since, a: { id: { at, v } } }. The first time, every copy already saved is written down as not sharp.
  const sharpChoices = async (all, ski) => {
    let k = null;
    try { k = JSON.parse(localStorage.getItem("tf:offSharp")); } catch {}
    if (!k || !k.a) { k = { since: Date.now(), a: {} }; for (const a of all) k.a[a.id] = { at: a.at, v: false }; }
    const todo = all.filter((a) => ski(a) && (!k.a[a.id] || k.a[a.id].at !== a.at));
    if (todo.length) {
      const fresh = todo.filter((a) => +a.at >= k.since);
      const set = fresh.length ? await r2Load() : null;
      if (fresh.length && !set) return null;   // no list: try again at the next sync, never send a copy without it
      for (const a of todo) k.a[a.id] = { at: a.at, v: +a.at >= k.since ? onR2(set, a.box) : !!(k.a[a.id] && k.a[a.id].v) };
    }
    try { localStorage.setItem("tf:offSharp", JSON.stringify(k)); } catch {}
    return k;
  };
  window.tfOfflineSharp = { onR2, choices: sharpChoices };   // for scripts/jan-test.mjs
  const sync = async () => {
    if (!admin() || !TrailMap.offline) return;
    if (N() && N().draws && !N().draws("offline")) return;   // Android: no native offline copies yet
    const ski = (a) => (a.sport || (a.ski ? "ski" : "mtb")) === "ski";
    const kept = await sharpChoices(load().filter((a) => a.d3), ski);
    if (!kept) return;
    // photos: saved on Satellite: the phone also keeps our own satellite photos for it (Esri's can't be kept), once the
    // site lists them (data/photo-backup.json, WinterTiles "back"); older app builds ignore it.
    const areas = load().filter((a) => a.d3).map((a) => ({ id: a.id, box: a.box, ...(a.boxes ? { boxes: a.boxes } : {}), ski: (a.sport || (a.ski ? "ski" : "mtb")) === "ski", sharp: +(a.dz0 || a.dz) >= 15 || !!(kept.a[a.id] && kept.a[a.id].v), ...(/^sat/.test(a.base || "") && (a.sport || "mtb") !== "ski" ? { photos: true } : {}) }));   // dz0: the detail first saved: a later "Full detail" doesn't make the iPhone fetch its whole copy again
    synced = true;
    TrailMap.offline({ areas }).then((r) => { packs = (r && r.areas) || {}; told = true; paint(); }).catch(() => {});
  };
  const later = (ms) => { clearTimeout(timer); timer = setTimeout(sync, ms); };
  if (TrailMap.addListener) TrailMap.addListener("offlinePacks", (r) => { packs = (r && r.areas) || {}; told = true; paint(); });
  // A save done (saved or missing some files) or an area deleted: the copy follows. Not while a save runs.
  let saving = null;   // the name of the area being saved (an event about another area doesn't end it)
  window.addEventListener("tf:offline", (e) => {
    const d = e.detail || {};
    if (d.state === "saving") { saving = d.name || saving || "?"; return; }
    if (!saving || d.name === saving) { saving = null; later(2000); }
  });
  window.addEventListener("online", () => later(5000));
  window.addEventListener("tf:admin", () => later(2000));
  later(30000);   // once the app has settled, so opening it stays as quick as before

  // Its line under each area in Offline maps (offline.js redraws the list; this adds to each row).
  const fr = () => !!(window.tfLang && window.tfLang.lang === "fr");
  const mb = (b) => (b < 1e6 ? t("under 1 MB") : b < 1e9 ? Math.round(b / 1e6) + (fr() ? " Mo" : " MB") : (b / 1e9).toFixed(1).replace(".", fr() ? "," : ".") + (fr() ? " Go" : " GB"));
  // The phone's own word: this line shows in the Android app too (its native 3D keeps the same copies).
  const android = !!(C.getPlatform && C.getPlatform() === "android");
  function line(p) {
    if (!p) return "";
    if (android) {
      if (p.saved) return "✓ " + t("Phone 3D copy saved") + ` (${mb(p.bytes || 0)})`;
      if (!navigator.onLine) return t("Phone 3D copy: not finished, it carries on with signal");
      return t("Phone 3D copy: saving") + ` ${p.pct || 0}%`;
    }
    if (p.saved) return "✓ " + t("iPhone 3D copy saved") + ` (${mb(p.bytes || 0)})`;
    if (!navigator.onLine) return t("iPhone 3D copy: not finished, it carries on with signal");
    return t("iPhone 3D copy: saving") + ` ${p.pct || 0}%`;
  }
  function paint() {
    const list = document.querySelector(".offline-card [data-list]");
    if (!list || !admin()) return;
    for (const li of list.children) {
      const id = (li.querySelector("[data-show]") || {}).dataset;
      const p = id && packs[id.show], div = li.querySelector("div");
      if (!div) continue;
      let el = div.querySelector("[data-n3d]");
      const text = line(p);
      // The map with no signal is the phone's own copy, so "Works with no signal" waits for it (alex 2026-12-18, airplane
      // mode at Niseko minutes after "Saved": black squares and blurry Winter photos, the phone's copy not done yet).
      const ok = div.querySelector(".ok"), wait = !!(p && !p.saved);
      if (ok && ok.hidden !== wait) ok.hidden = wait;
      if (!text) { if (el) el.remove(); continue; }
      if (!el) { el = document.createElement("span"); el.dataset.n3d = ""; el.style.display = "block"; div.append(el); }
      const full = wait ? t("Not ready for no signal yet") + " · " + text : text, cls = wait ? "warn" : "muted";
      if (el.textContent !== full) el.textContent = full;
      if (el.className !== cls) el.className = cls;
    }
  }
  const watch = () => {
    const list = document.querySelector(".offline-card [data-list]");
    if (!list) return false;
    // Opened before the first sync (30 s after the app opens): ask now, so each area's line is right at once.
    new MutationObserver(() => { paint(); if (!synced && !saving && list.children.length) later(0); }).observe(list, { childList: true });
    return true;
  };
  if (!watch()) setTimeout(watch, 3000);
})();
