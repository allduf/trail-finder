// Ski resort names on the map in Japan (alex 2026-11-14: "add resort name in japan"). In Canada the resorts are
// known places; in Japan nothing on the Skiing map said which ski area a group of lifts was. Each resort gets a name
// tag, in English (romaji when there is no English name), on the flat map and the 3D map, only in Skiing and only while
// the map is in Japan (alex 2026-10-30: Japan things only there). Tapping it opens a short card: the English and
// Japanese names, how many lifts are on the map, a button to show the whole resort, and the resort's own website.
// Data: the resorts and lifts of the Japan squares (jp/w/, scripts/build-japan.mjs, from OpenStreetMap's
// landuse=winter_sports areas; zip lines aren't counted as lifts), handed over by lifts.js (tfLifts.all, "tf:jp-lifts"). The few names OpenStreetMap
// only has in Japanese, or has wrong, are fixed below from the resorts' own websites; Niseko United and Kagura are one
// area in OpenStreetMap but four and three ski areas on the mountain, so they're split by their lifts' names.
(() => {
  "use strict";
  const map = window.tfLeaflet;
  if (!map || !window.L) return;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const isSki = () => document.body.classList.contains("sport-ski");
  const inJapan = (b) => b.getNorth() > 24 && b.getSouth() < 46.5 && b.getEast() > 122 && b.getWest() < 146.5;
  const MIN_Z = 9, ALL_Z = 11, BIG = 4;   // names from zoom 9 (the resorts with 4+ lifts), every resort from zoom 11

  // ---------- names OpenStreetMap has only in Japanese, or wrong (by the Japanese name, else the English one) ----------
  const FIX = {
    "湯殿山スキー場": { name: "Yudonosan Ski Area" },
    "八甲田ロープウェー": { name: "Hakkoda Ropeway" },
    "夜越山スキー場": { name: "Yogoshiyama Ski Area" },
    "たらのきだいスキー場": { name: "Taranokidai Ski Area" },
    "松山スキー場": { name: "Matsuyama Ski Area" },
    "谷川岳天神平スキー場": { name: "Tanigawadake Tenjindaira" },   // "Mt. T" in OpenStreetMap
    "白馬白馬岩岳": { ja: "白馬岩岳" },
    "Furano ski resort": { name: "Furano Ski Resort", page: "https://www.princehotels.co.jp/ski/furano/winter/" },
    // No website in OpenStreetMap, on resorts alex visits: their cards said to check a website with no link (2026-12-31).
    "栂池高原": { page: "https://www.tsugaike.gr.jp/" },
    "白馬五竜": { page: "https://www.hakubagoryu.jp/?season=winter" },
    "小樽天狗山スキー場": { page: "https://tenguyama.ckk.chuo-bus.co.jp/" },
    "大雪山層雲峡黒岳スキー場": { page: "https://www.rinyu.co.jp/kurodake/" },
    "Santa present park": { name: "Santa Present Park" },
    "St. Mary": { name: "Miyagi Zao St. Mary" },
    "Prince Hotels and Resorts Karuizawa": { name: "Karuizawa Prince Hotel Ski Resort" },
    // Kagura (Prince Hotels) is one resort of three areas joined by lifts.
    "Mitsumata Area": { name: "Kagura · Mitsumata", part: "Kagura", page: "https://www.princehotels.co.jp/ski/kagura/winter/" },
    "Kagura Area": { name: "Kagura", part: "Kagura", page: "https://www.princehotels.co.jp/ski/kagura/winter/" },
    "Tashiro Area": { name: "Kagura · Tashiro", part: "Kagura", page: "https://www.princehotels.co.jp/ski/kagura/winter/" },
  };
  // One OpenStreetMap area, several ski areas: each named by its own lifts (the lift names they're known by). A lift
  // no rule names (a short chair high between two areas) counts in the whole resort but doesn't move any name tag.
  const SPLIT = {
    "Niseko United": [
      { name: "Grand Hirafu", ja: "ニセコグラン・ヒラフ", page: "https://www.grand-hirafu.jp/", re: /^(ace|king|holiday)\b/i },
      { name: "Hanazono", ja: "ニセコHANAZONO", page: "https://hanazononiseko.com/", re: /hanazono/i },
      { name: "Niseko Village", ja: "ニセコビレッジ", page: "https://www.niseko-village.com/", re: /village|^niseko gondola$|^banzai/i },
      { name: "Annupuri", ja: "ニセコアンヌプリ", page: "https://annupuri.info/", re: /annupuri|^jumbo|^dream/i },
    ],
  };
  const latin = (s) => !/[^\u0000-ɏ -⁯·]/.test(s || "");

  // ---------- the resorts, from the lifts lifts.js has ----------
  let list = [], key = "";
  function build() {
    const all = window.tfLifts && window.tfLifts.all ? window.tfLifts.all() : null;
    if (!all) return;
    const byR = {};
    for (const l of all.lifts) if (String(l.r).startsWith("jp:") && l.g && l.g.length && l.k !== "zip_line") (byR[l.r] = byR[l.r] || []).push(l);
    const k = Object.keys(byR).length + ":" + all.lifts.length;
    if (k === key) return;
    key = k;
    const boxOf = (ls) => { const b = L.latLngBounds([]); for (const l of ls) for (const p of l.g) b.extend(p); return b; };
    const out = [];
    for (const [id, ls] of Object.entries(byR)) {
      const r = all.resorts[id];
      if (!r) continue;
      const fix = FIX[r.ja] || FIX[r.name] || {};
      const base = { id, name: fix.name || r.name, ja: fix.ja || r.ja || "", page: fix.page || r.page || "", part: fix.part || "", n: ls.length, box: boxOf(ls) };
      const split = SPLIT[base.name];
      if (split) {
        for (const s of split) {
          const mine = ls.filter((l) => s.re.test(l.n || ""));
          if (mine.length) out.push({ ...base, id: id + ":" + s.name, name: s.name, ja: s.ja, page: s.page, part: base.name, n: mine.length, box: boxOf(mine) });
        }
        continue;
      }
      out.push(base);
    }
    // The same resort twice (two areas with one name): one tag, all its lifts.
    const seen = new Map();
    list = [];
    for (const r of out) {
      const o = seen.get(r.name);
      if (o && o.box.getCenter().distanceTo(r.box.getCenter()) < 4000) { o.n += r.n; o.box.extend(r.box); o.ids.push(r.id); continue; }
      r.ids = [r.id]; seen.set(r.name, r); list.push(r);
    }
    for (const r of list) r.at = r.box.getCenter();
    list.sort((a, b) => b.n - a.n);
  }

  // ---------- the map ----------
  const css = document.createElement("style");
  css.textContent = `
.jr-pin { position: relative; box-sizing: border-box; display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px 2px 6px; border-radius: 999px; background: #1d2b3a; color: #fff; border: 1.5px solid #fff; box-shadow: 0 1px 4px #0008; font: 700 11px/1.25 system-ui, sans-serif; white-space: nowrap; cursor: pointer; transform: translate(-50%, -50%); }
.jr-pin svg { flex: none; }
.jr-pin.small { font-size: 9.5px; padding: 1px 7px 1px 5px; }
.jr-pin.jr-crowd { display: none; }
dialog.jr-dlg { border: 1px solid var(--line); border-radius: 14px; background: var(--panel); color: var(--fg); padding: 14px 14px 12px; width: min(420px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); overflow: auto; box-shadow: 0 10px 40px rgba(0,0,0,.3); font: inherit; box-sizing: border-box; }
dialog.jr-dlg::backdrop { background: rgba(0,0,0,.45); }
dialog.jr-dlg h2 { margin: 0 40px 2px 0; font-family: var(--font-display); font-size: 1.25rem; overflow-wrap: anywhere; }
dialog.jr-dlg .jr-ja { margin: 0 0 6px; font-size: 1rem; }
dialog.jr-dlg .jr-sub { margin: 0 0 10px; color: var(--muted); font-size: .86rem; }
dialog.jr-dlg .jr-x { position: absolute; top: 10px; right: 10px; width: 36px; height: 36px; border-radius: 50%; border: 1px solid var(--line); background: var(--bg); color: var(--fg); font-size: 18px; cursor: pointer; }
dialog.jr-dlg .jr-btns { display: flex; flex-wrap: wrap; gap: 6px; margin: 4px 0 8px; }
dialog.jr-dlg .jr-btns > * { margin: 0; box-sizing: border-box; height: 44px; }
dialog.jr-dlg .jr-btns button, dialog.jr-dlg .jr-btns a { min-height: 40px; padding: 8px 14px; border-radius: 999px; border: 1px solid var(--line); background: var(--chip); color: var(--fg); font: inherit; font-size: .88rem; font-weight: 600; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; }
dialog.jr-dlg .jr-btns .go { background: #1d2b3a; border-color: #1d2b3a; color: #fff; }
dialog.jr-dlg .jr-h3 { margin: 8px 0 4px; font-size: .95rem; }
dialog.jr-dlg .jr-lifts { list-style: none; margin: 0 0 6px; padding: 0; font-size: .86rem; }
dialog.jr-dlg .jr-lifts li { padding: 5px 0; border-bottom: 1px solid var(--line); }
dialog.jr-dlg .jr-st { display: inline-block; padding: 0 7px; border-radius: 999px; background: var(--chip); font-size: .78rem; font-weight: 700; }
dialog.jr-dlg .jr-h, dialog.jr-dlg .jr-c { color: var(--muted); font-size: .8rem; }
dialog.jr-dlg .jr-foot { margin: 6px 0 0; font-size: .8rem; color: var(--muted); line-height: 1.4; }
`;
  document.head.appendChild(css);
  const icon = () => (window.tfLineName && window.tfLineName("ski", 13)) || "";
  const pins = L.layerGroup();
  let glMarkers = [];
  const shown = () => isSki() && map.getZoom() >= MIN_Z && inJapan(map.getBounds()) && list.length > 0;
  function draw() {
    pins.clearLayers();
    glMarkers.forEach((m) => m.remove()); glMarkers = [];
    if (!shown()) { if (map.hasLayer(pins)) map.removeLayer(pins); return; }
    if (!map.hasLayer(pins)) pins.addTo(map);
    const z = map.getZoom(), view = window.tfSeen ? window.tfSeen(0.2) : map.getBounds().pad(0.2);   // the ground a tilted 3D map shows too (Japan report N4)
    const gl = window.trailMap3d && window.maplibregl ? window.trailMap3d : null;
    for (const r of list) {
      if (z < ALL_Z && r.n < BIG) continue;
      if (!view.contains(r.at)) continue;
      const html = `<span class="jr-pin${r.n < BIG ? " small" : ""}">${icon()}${esc(r.name)}</span>`;
      const m = L.marker(r.at, { icon: L.divIcon({ className: "", html, iconSize: [0, 0], iconAnchor: [0, 0] }), keyboard: true, title: r.name, zIndexOffset: 450, n: r.n });
      m.on("click", (e) => { if (planning()) return; L.DomEvent.stopPropagation(e); open(r); });   // planning a tour: a point there
      pins.addLayer(m);
      if (gl) {
        const el = document.createElement("div"); el.title = r.name; el.innerHTML = html; el.firstElementChild.style.transform = "none";   // MapLibre centres it
        el.addEventListener("click", (e) => { if (planning()) return; e.stopPropagation(); open(r); });
        glMarkers.push(new maplibregl.Marker({ element: el, anchor: "center", opacityWhenCovered: 1 }).setLngLat([r.at.lng, r.at.lat]).addTo(gl));
      }
    }
    requestAnimationFrame(() => { declutter(); if (gl && window.tf3dUnclutter) window.tf3dUnclutter(); });   // (the web 3D map's new names go to their places at once)
  }
  const planning = () => !!document.querySelector(".sk-planbar:not([hidden])");
  // The flat map: a name that would touch one already placed waits for a closer zoom, the bigger resorts first (the
  // 3D map does its own, map3d.js unclutter).
  let lastSig = "";
  function declutter(moved) {   // moved: only the pins were laid out again (tf:pins-laid)
    // Native 3D draws the chips with no room of their own (it lets pins overlap and leans on the page): give them pin-spread.js's
    // native room, so chips that just clear each other here don't touch there (Fable review, 2026-12-16).
    // Its tilt known (tfNativeCam), native-pins.js chooses them itself, on its own tilted screen: all go to it.
    const nat = !!(window.tfNative && window.tfNative.isOpen && window.tfNative.isOpen()), grow = nat ? 0.45 : 0;
    const own = nat && !!(window.tfNativeNamesFit && window.tfPinSpread && window.tfPinSpread.view && window.tfPinSpread.view());
    // (all put back first, then all read: the page's layout is worked out once)
    const all = [], els = [];
    pins.eachLayer((m) => { const el = m.getElement && m.getElement(), s = el && el.firstElementChild; if (!s) return; s.classList.remove("jr-crowd"); s.style.left = s.style.top = ""; els.push([m, s]); });
    els.forEach(([m, s]) => { const b = s.getBoundingClientRect(), dx = (b.width * grow) / 2, dy = (b.height * grow) / 2; all.push({ s, n: m.options.n || 0, r: { left: b.left - dx, right: b.right + dx, top: b.top - dy, bottom: b.bottom + dy, width: b.width } }); });
    all.sort((a, b) => b.n - a.n);
    // (the pins as they sit now: a name on one goes just beside it, pin-spread.js nameAt)
    // (null: the pins aren't laid out for this view yet; names only keep off each other until they are, tf:pins-laid)
    const PS = window.tfPinSpread, laid = !nat && PS && PS.nameAt ? PS.boxes() : null, at = laid && PS.nameAt, mr = map.getContainer().getBoundingClientRect();
    const kept = at ? laid.map((k) => ({ x: k.x + mr.left, y: k.y + mr.top, w: k.w, h: k.h })).concat(window.tfPinButtons ? window.tfPinButtons(mr).map((k) => ({ x: k.x + mr.left, y: k.y + mr.top, w: k.w, h: k.h })) : []) : [], gap = 4;   // (and off the map's own buttons, second look Z23)
    for (const p of all) {
      if (!p.r.width) continue;
      const box = { x: (p.r.left + p.r.right) / 2, y: (p.r.top + p.r.bottom) / 2, w: p.r.right - p.r.left, h: p.r.bottom - p.r.top };
      let d = [0, 0];
      if (!own) d = at ? at(box, kept, gap) : kept.some((k) => Math.abs(k.x - box.x) < (k.w + box.w) / 2 + gap && Math.abs(k.y - box.y) < (k.h + box.h) / 2 + gap) ? null : d;
      p.s.classList.toggle("jr-crowd", !d);
      p.s.style.left = d && d[0] ? `${d[0]}px` : ""; p.s.style.top = d && d[1] ? `${d[1]}px` : "";
      if (d) { box.x += d[0]; box.y += d[1]; kept.push(box); }
    }
    // Native 3D sends its pins again now the hidden ones are marked (a class change fires no layeradd: it could have sent
    // them all just before this frame, as stacked dark squares; Japan report N1).
    const sig = all.map((p) => p.s.textContent + p.s.className + p.s.style.left + p.s.style.top).join("|");
    if (moved === true && sig === lastSig) return;
    lastSig = sig;
    window.dispatchEvent(new Event("tf:sc-declutter"));
  }
  let drawT = 0;
  const later = () => { clearTimeout(drawT); drawT = setTimeout(() => { build(); draw(); }, 60); };
  map.on("moveend zoomend", later);
  window.addEventListener("tf:seen", later);   // the 3D map moved by itself (a tilt, a flight): chips on the far ground (map3d.js)
  window.addEventListener("tf:jp-lifts", later);
  window.addEventListener("tf:pins-laid", () => { if (map.hasLayer(pins) && !(window.tfNative && window.tfNative.isOpen && window.tfNative.isOpen())) declutter(true); });   // the pins moved: the names beside them
  window.addEventListener("tf:sport", later);
  // Skiing's files often load after the 3D map was built: draw on that one too.
  window.addEventListener("tf:map3d", () => {
    const gl = window.trailMap3d; if (!gl) return;
    if (gl.style && (gl.style._loaded || gl.isStyleLoaded())) later(); else { gl.once("style.load", later); gl.once("load", later); }
  });
  let lastSki = isSki();
  new MutationObserver(() => { if (isSki() !== lastSki) { lastSki = isSki(); later(); } }).observe(document.body, { attributes: true, attributeFilter: ["class"] });

  // ---------- live lift status ----------
  // alex's Japan trip (2026-12-10): many Japanese resorts post their lift status through one system (yukiyama, the
  // resorts' own status pages read from it; open to other sites). Unofficial and undocumented: shown as the resort's
  // status with its time, saved on the device for no signal, never as "open". Ask its owner before the public launch.
  // [rule on the resort's English or Japanese name, yukiyama ski area id] (checked by lift names, 2026-12-10; Norikura, Sanosaka and Kashimayari 2026-12-31).
  const LIVE = [[/hirafu/i, 390], [/hanazono/i, 379], [/niseko village/i, 394], [/^annupuri|niseko annupuri/i, 393], [/kiroro/i, 392],
    [/happo/i, 229], [/iwatake/i, 228], [/tsugaike/i, 227], [/hakuba ?47/i, 252], [/goryu/i, 230], [/cortina/i, 251],
    [/hakuba norikura|白馬乗鞍/i, 226], [/sanosaka|さのさか/i, 231], [/kashimayari|鹿島槍/i, 232],
    [/suginohara|杉ノ原/i, 150], [/akakura kanko|赤倉観光/i, 128], [/^kagura$/i, 133], [/naeba|苗場/i, 132]];
  // Kagura's one feed lists all three of its areas (Mitsumata, Kagura, Tashiro): every Kagura card shows it, said so.
  const liveId = (r) => { if (r.part === "Kagura") return 133; const hit = LIVE.find(([re]) => re.test(r.name || "") || re.test(r.ja || "")); return hit ? hit[1] : 0; };
  const YK = "https://web-api.yukiyama.biz/web-api/latest-facility/backward?facilityType=lift&skiareaId=";
  const WORD = { OPERATING: "Running", STANDBY: "Standby", SUSPENDED: "Not running", TODAY_CLOSED: "Closed", OPERATION_TEMPORARILY_SUSPENDED: "Stopped for now", OPERATION_SLOWED: "Running slowly" };
  // A status stays until the resort changes it, so a day-old change can still be today's. In season lifts change every
  // day: a newest change older than a week means the feed isn't kept now (before the season, or stopped): no list.
  const STALE_H = 7 * 24;
  const sig = () => { if (AbortSignal.timeout) return AbortSignal.timeout(8000); const c = new AbortController(); setTimeout(() => c.abort(), 8000); return c.signal; };
  const liftSaved = (id) => { try { const v = JSON.parse(localStorage.getItem("tf:jpLift:" + id) || "null"); return v && Array.isArray(v.lifts) && v.at > 0 && Date.now() - v.at < 48 * 3600e3 ? v : null; } catch { return null; } };
  // As the resorts type them (Japan check, 2026-12-31): hours in wide Japanese digits ("９:00") or left blank (":00", shown
  // as "Closed :00-:00"), and the lift's own name again as its note ("Niseko Gondola", twice).
  const hour = (t) => { const x = String(t || "").normalize("NFKC").trim(); return /^\d{1,2}:\d\d/.test(x) ? x : ""; };
  const bare = (t) => String(t || "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const note = (c, n) => { const x = String(c || "").trim(); return bare(x) && bare(x) !== bare(n) ? x : ""; };
  async function liftsOf(id) {
    // t = the minute: at a plain address the system hands the first reader its old copy, however old, and only then reads
    // the new one (x-cache-status STALE, which a page can't see). On 2026-12-23 at 9:40 a.m. Kiroro's gondola read
    // "Closed" that way, then "Running" 30 s later. A new minute has no old copy to give.
    const t = Math.floor(Date.now() / 6e4);
    const get = (lang) => fetch(`${YK}${id}&lang=${lang}&t=${t}`, { cache: "no-store", signal: sig() }).then((x) => { if (!x.ok) throw new Error(x.status); return x.json(); }).then((j) => (Array.isArray(j && j.results) ? j.results : []));
    const en = await get("en");
    if (!en.length) return { at: Date.now(), lifts: [] };
    // Some resorts give no English names: the Japanese ones. Still nameless = a failed reading (the saved copy stays).
    const ja = en.some((l) => !String(l.name || "").trim()) ? await get("ja") : [];
    const lifts = en.map((l) => { const n = String(l.name || "").trim() || String((ja.find((x) => x.id === l.id) || {}).name || "").trim(); return { n, s: String(l.status || ""), from: hour(l.start_time), to: hour(l.end_time), c: note(l.comment, n), u: l.updateDate || "" }; });
    if (lifts.some((l) => !l.n)) throw new Error("names");
    const v = { at: Date.now(), lifts };
    try { localStorage.setItem("tf:jpLift:" + id, JSON.stringify(v)); } catch {}
    return v;
  }
  // Japan time, like the lift hours the resorts give; the year once it isn't this one.
  const when = (t) => { const d = new Date(t); return d.toLocaleString(window.tfLang && window.tfLang.lang === "fr" ? "fr-CA" : "en-CA", { timeZone: "Asia/Tokyo", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", ...(Date.now() - d > 300 * 864e5 ? { year: "numeric" } : {}) }); };
  // The system changes the word by itself with each lift's hours: every lift reads STANDBY before it opens (seen 7 a.m. on
  // Dec 11), OPERATING during its hours and TODAY_CLOSED once it has closed (Dec 23, 9:45 a.m. and 2 a.m.), while its
  // time stays that of the resort's own last change, days before. So a closed lift never gets a day: "Closed (status set Dec 12)" at night read as if the
  // gondola had been closed since the 12th (Japan pass, 2026-12-22).
  // One lift can stay OPERATING all night (Tsugaike's Tsuga No.2 at 4:55 a.m., hours 9:00-15:30; rehearsal 2026-12-23): never
  // "Running" outside the hours the resort gives for it.
  const mins = (t) => { const m = /^(\d{1,2}):(\d\d)/.exec(t || ""); return m ? +m[1] * 60 + +m[2] : null; };
  const outside = (l, now = Date.now()) => { const a = mins(l.from), b = mins(l.to), d = new Date(now + 9 * 3600e3), n = d.getUTCHours() * 60 + d.getUTCMinutes(); return a != null && b != null ? a < b && (n < a || n > b) : a != null ? n < a : b != null ? n > b : n < 5 * 60 || n >= 23 * 60; };   // (one hour given, or none: "Running" at 5 a.m. at Akakura Kanko, second look Z14)
  const word = (l, now) => ((l.s === "OPERATING" || l.s === "OPERATION_SLOWED") && outside(l, now) ? "Outside its hours" : WORD[l.s] || "Status not given");
  // saved: a copy kept on the device (shown with its time while reading, or when the reading failed).
  function liftsHtml(v, failed, saved, kagura) {
    if (!v) return `<p class="jr-sub">${failed ? "Lift status couldn't be read (no connection, or the resort's system didn't answer)." : "Reading the lift status…"}</p>`;
    if (!v.lifts.length) return `<p class="jr-sub">The resort's status system lists no lifts just now.</p>`;
    // (the feed's times have 6 decimals: cut to 3 for Safari)
    const newest = v.lifts.map((l) => Date.parse(String(l.u || "").replace(/(\.\d{3})\d+/, "$1")) || 0).reduce((a, b) => Math.max(a, b), 0);
    if (newest && Date.now() - newest > STALE_H * 3600e3) return `<p class="jr-sub"><span>The resort's status system has no recent status</span> (<span>last change</span> ${esc(when(newest))} <span>Japan time</span>).</p>`;
    const times = [saved ? "" : `<span>read</span> ${esc(when(v.at))}`, newest ? `<span>last change by the resort</span> ${esc(when(newest))}` : ""].filter(Boolean).join(", ");
    return `${kagura ? `<p class="jr-sub">All three Kagura areas (Mitsumata, Kagura, Tashiro).</p>` : ""}<ul class="jr-lifts">${v.lifts.map((l) => `<li><b>${esc(l.n)}</b> <span class="jr-st">${esc(word(l))}</span>${l.from && l.to && !(l.c.includes(l.from) && l.c.includes(l.to)) ? ` <span class="jr-h">${esc(l.from)}-${esc(l.to)}</span>` : ""}${l.c ? `<br><span class="jr-c">${esc(l.c)}</span>` : ""}</li>`).join("")}</ul>
      <p class="jr-foot">${saved ? `<span>Saved copy from</span> ${esc(when(v.at))} <span>Japan time</span>${failed ? "" : " (<span>reading the latest…</span>)"}. ` : ""}<span>As the resort's status system gives it</span>${times ? ` (${times} <span>Japan time</span>)` : ""}. <span>It shows a lift as closed outside its hours.</span> <span>It can be late or wrong: check at the resort.</span></p>`;
  }

  // ---------- the resort's card ----------
  const dlg = document.createElement("dialog");
  dlg.className = "jr-dlg";
  dlg.setAttribute("aria-label", "Ski resort");
  document.body.appendChild(dlg);
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  function open(r) {
    const ja = r.ja && r.ja !== r.name ? r.ja : "";
    dlg.innerHTML = `<button type="button" class="jr-x" aria-label="Close">✕</button>
      <h2>${esc(r.name)}</h2>
      ${ja ? `<p class="jr-ja" lang="ja" translate="no">${esc(ja)}</p>` : ""}
      <p class="jr-sub">${r.n === 1 ? "Ski resort · 1 lift on the map" : `Ski resort · ${r.n} lifts on the map`}</p>
      ${r.part ? `<p class="jr-sub">Part of ${esc(r.part)}</p>` : ""}
      ${RULES[r.name] ? `<p class="jr-sub"><span>${esc(RULES[r.name][0])}</span> <a href="${RULES[r.name][1]}" target="_blank" rel="noopener">Resort's safety page ↗</a></p>` : ""}
      <div class="jr-btns">
        <button type="button" class="go" data-show>Show the whole resort</button>
        ${r.page ? `<a href="${esc(/^https?:/.test(r.page) ? r.page : "https://" + r.page)}" target="_blank" rel="noopener">Resort website ↗</a>` : ""}
      </div>
      ${liveId(r) ? `<h3 class="jr-h3">Lift status</h3><div class="jr-live">${liftsHtml(liftSaved(liveId(r)), false, true, r.part === "Kagura")}</div>` : ""}
      <p class="jr-foot">${liveId(r) ? "Opening dates and tickets" : "Opening dates, hours, lift status and tickets"}: check the resort's own website. Resort name and lifts from OpenStreetMap${r.part || FIXED.has(r.name) ? ", names checked against the resort's website" : ""}.</p>`;
    dlg.querySelector(".jr-x").onclick = () => dlg.close();
    dlg.querySelector("[data-show]").onclick = () => { dlg.close(); map.fitBounds(r.box.pad(0.15), { maxZoom: 15 }); };
    if (!dlg.open) dlg.showModal();
    // The live status after the card shows (2 s rule: the card never waits on the network).
    const id = liveId(r), box = dlg.querySelector(".jr-live");
    if (id && box) liftsOf(id).then((v) => { if (box.isConnected) box.innerHTML = liftsHtml(v, false, false, r.part === "Kagura"); }).catch(() => { if (box.isConnected) box.innerHTML = liftsHtml(liftSaved(id), true, true, r.part === "Kagura"); });
  }
  // A resort's own rule on leaving its runs, in its words made short (rusutsu.com/en/safety-management, read 2027-01-01).
  const RULES = { "Rusutsu Resort Ski Area": ["Rusutsu's rules: no skiing outside the resort's boundaries, and none on closed runs.", "https://rusutsu.com/en/safety-management/"] };
  const FIXED = new Set(Object.values(FIX).map((f) => f.name).filter(Boolean));

  // liveFor(id): does a card of this resort (or of one of its parts) have a live lift list? (lifts.js, the lift's box)
  window.tfJpResorts = { word, liveFor: (id) => (build(), list.some((r) => r.ids.some((x) => x === id || x.startsWith(id + ":")) && !!liveId(r))), list: () => (build(), list.map((r) => ({ name: r.name, ja: r.ja, n: r.n, lat: +r.at.lat.toFixed(4), lon: +r.at.lng.toFixed(4), page: r.page }))), open: (name) => { build(); const r = list.find((x) => x.name === name); if (r) open(r); }, latin };
  later();
})();
