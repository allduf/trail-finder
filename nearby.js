// Ride together with no signal (alex 2026-12-07, mostly for Adventure moto, every sport gets it): where your group is
// when there's no cell signal. Opt-in, and only while it's on.
// - Phone to phone over Bluetooth (the TrailMesh plugin in the iPhone and Android apps): Trail Finder phones in the
//   same group swap where they are, a few hundred metres apart, and pass on the others they heard (up to 3 hops).
//   Encrypted with a key made from the group code, so phones outside the group see nothing.
// - Joining: the leader taps "Start a group ride", the others nearby tap "Join a group nearby" and then the leader's
//   name (alex's pick, 2026-12-07). A saved crew joins with one tap, no pairing. Someone already sharing a live
//   location link (live.js) uses that same group, so one group covers both, with and without signal.
// - A Meshtastic radio (the rider's own, linked over Bluetooth): the radio's packets come here and the positions of the
//   radios the rider picked are read (readFrame below), so they show with the group too. The phone hands its own
//   position to the radio, for radios without their own GPS.
// - Satellite messengers (Garmin inReach MapShare, ZOLEO...): a saved link to each rider's own map page.
// - Each rider's last known spot and time stay (3 h), with a short track behind.
// The group view in live.js draws the riders (pins, red tag after 3 min with no contact, initials, distance, meeting
// spot): this file only supplies them, as window.tfNearby.riders() and the "tf:nearby" event.
(() => {
  "use strict";
  if (window.tfNearby) return;
  const C = window.Capacitor;
  const APP = !!(C && C.isNativePlatform && C.isNativePlatform());
  const NATIVE = APP && !!(C.nativePromise && C.addListener && (C.PluginHeaders || []).some((h) => h.name === "TrailMesh"));
  const call = (m, a) => (NATIVE ? C.nativePromise("TrailMesh", m, a || {}) : Promise.reject(new Error("no app")));
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ls = {
    get(k, d) { try { const v = localStorage.getItem("tf:" + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { if (v == null) localStorage.removeItem("tf:" + k); else localStorage.setItem("tf:" + k, JSON.stringify(v)); } catch {} },
  };
  const rand = (n) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map((b) => "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"[b % 57]).join(""); };
  const CODE_RE = /^[A-Za-z0-9_-]{12,40}$/;
  const KEEP_MS = 3 * 3600000, LOST_MS = 3 * 60000, TRACK_MAX = 60;
  const sportNow = () => ["ski", "hunt", "fish", "moto", "hike"].find((s) => document.body.classList.contains("sport-" + s)) || "mtb";

  // ---------- saved on this phone only ----------
  let st = ls.get("nearby", null) || { on: false, grp: "", saver: false };
  let crew = ls.get("nearbyCrew", null);                      // { grp, at } the group saved as "my crew"
  let shown = ls.get("nearbyRadios", []) || [];               // radio node numbers picked to show with the group
  let sats = ls.get("nearbySat", []) || [];                   // [{ name, url }] satellite messenger map links
  let riders = ls.get("nearbyRiders", {}) || {};              // id -> rider, with track
  let nodes = {};                                             // radio nodes heard: num -> { num, name, short, lat, lon, at }
  let myNode = 0;
  let status = { bt: NATIVE ? "" : "none", on: false, phones: 0, radio: "none", radioName: "", invite: false };
  let invites = [], looking = false, radioList = null, finding = false, msg = "", you = null;

  const liveShare = () => { const s = ls.get("liveShare", null); return s && s.until > Date.now() && CODE_RE.test(s.grp || "") ? s : null; };
  function myId() {
    const s = liveShare();
    if (s && s.id) return s.id;
    let id = ls.get("nearbyId", "");
    if (!/^[A-Za-z0-9]{8,16}$/.test(id)) { id = rand(12); ls.set("nearbyId", id); }
    return id;
  }
  const myName = () => (ls.get("liveName", "") || (window.tfAccount && window.tfAccount.name ? window.tfAccount.name() : "") || "").trim().slice(0, 24);

  // ---------- riders ----------
  function prune() {
    const now = Date.now();
    for (const id of Object.keys(riders)) if (!(now - riders[id].at < KEEP_MS)) delete riders[id];
  }
  function take(r, via) {
    if (!r || !r.id || !isFinite(r.lat) || !isFinite(r.lon) || !(r.at > 0) || r.at > Date.now() + 600000) return false;
    const old = riders[r.id];
    if (old && old.at >= r.at && (!r.meet || (old.meet ? old.meet.at >= r.meet.at : r.meet.clear))) return false;
    // An older copy (passed on by another phone) that brings only a newer meeting spot keeps the newer position:
    // never an older spot with a newer time (ADV bug hunt G8, 2026-12-17).
    const older = !!(old && old.at >= r.at);
    const track = old ? old.track.slice() : [];
    const last = track[track.length - 1];
    if (!older && (!last || Math.abs(last[0] - r.lat) + Math.abs(last[1] - r.lon) > 0.00015)) track.push([+r.lat.toFixed(6), +r.lon.toFixed(6), r.at]);
    riders[r.id] = {
      id: r.id, name: String((older ? old.name : r.name) || (old && old.name) || "").slice(0, 40), lat: older ? old.lat : r.lat, lon: older ? old.lon : r.lon, at: Math.max(r.at, old ? old.at : 0), via: older ? old.via : via,
      grp: older ? old.grp : via === "radio" ? "radio" : st.grp, hops: older ? old.hops : r.hops || 0,
      battery: older ? old.battery : r.batt != null && r.batt <= 100 ? r.batt : r.battery != null ? r.battery : old ? old.battery : null,
      // a meeting spot taken back comes as { clear, at }
      meet: r.meet ? (r.meet.clear || !(r.meet.at > Date.now() - 3600000) ? null : r.meet) : old ? old.meet : null,
      track: track.slice(-TRACK_MAX),
    };
    return true;
  }
  let saveT = 0, fireT = 0;
  function changed() {
    if (!saveT) saveT = setTimeout(() => { saveT = 0; prune(); ls.set("nearbyRiders", riders); }, 10000);
    if (!fireT) fireT = setTimeout(() => { fireT = 0; window.dispatchEvent(new CustomEvent("tf:nearby", { detail: { count: list().length } })); render(); }, 300);
  }
  function list() {
    const now = Date.now();
    return Object.values(riders).filter((r) => now - r.at < KEEP_MS && (r.via === "radio" ? shown.includes(r.num) : r.grp === st.grp))
      .map((r) => ({ id: r.id, name: r.name, lat: r.lat, lon: r.lon, at: r.at, via: r.via, grp: r.grp, hops: r.hops, battery: r.battery, meet: r.meet, track: r.track, approx: r.approx || 0 }));
  }

  // ---------- Meshtastic packets (FromRadio protobufs, https://github.com/meshtastic/protobufs mesh.proto) ----------
  // Only what's needed: node_info (num, user names, position, last_heard), and packets with a Position or a User.
  function fields(b, from, to) {
    const out = [];
    let i = from;
    const vint = () => { let v = 0, m = 1, x; do { if (i >= to) throw new Error("cut"); x = b[i++]; v += (x & 0x7f) * m; m *= 128; } while (x & 0x80); return v; };
    while (i < to) {
      const tag = vint(), f = Math.floor(tag / 8), w = tag & 7;
      if (w === 0) out.push([f, vint()]);
      else if (w === 1) { out.push([f, i, 8]); i += 8; }
      else if (w === 2) { const n = vint(); if (i + n > to) throw new Error("cut"); out.push([f, i, n]); i += n; }
      else if (w === 5) { if (i + 4 > to) throw new Error("cut"); out.push([f, i, 4]); i += 4; }
      else throw new Error("wire");
    }
    return out;
  }
  const u32 = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
  const s32 = (b, i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24);
  const str = (b, i, n) => new TextDecoder().decode(b.subarray(i, i + n));
  function position(b, i, n) {
    const p = {};
    for (const f of fields(b, i, i + n)) {
      if (f[0] === 1 && f.length === 3) p.lat = s32(b, f[1]) / 1e7;
      else if (f[0] === 2 && f.length === 3) p.lon = s32(b, f[1]) / 1e7;
      else if (f[0] === 4 && f.length === 3) p.time = u32(b, f[1]);
      else if (f[0] === 23 && f.length === 2) p.bits = f[1];
    }
    // A channel can round positions on purpose (precision_bits): about 2.9 km at 13 bits, 23 km at 10 (Meshtastic's table)
    if (p.bits > 0 && p.bits < 32) p.approx = Math.round(23300 * Math.pow(2, 10 - p.bits));
    return p;
  }
  function user(b, i, n) {
    const u = {};
    for (const f of fields(b, i, i + n)) {
      if (f[0] === 2 && f.length === 3) u.name = str(b, f[1], f[2]);
      else if (f[0] === 3 && f.length === 3) u.short = str(b, f[1], f[2]);
    }
    return u;
  }
  // One FromRadio packet -> { me } | { node: { num, name, short, lat, lon, at } } | null
  function readFrame(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    try {
      for (const f of fields(b, 0, b.length)) {
        if (f[0] === 3 && f.length === 3) { const m = fields(b, f[1], f[1] + f[2]).find((x) => x[0] === 1 && x.length === 2); return m ? { me: m[1] } : null; }
        if (f[0] === 4 && f.length === 3) {   // node_info
          const n = { num: 0 };
          let heard = 0;
          for (const g of fields(b, f[1], f[1] + f[2])) {
            if (g[0] === 1 && g.length === 2) n.num = g[1];
            else if (g[0] === 2 && g.length === 3) Object.assign(n, user(b, g[1], g[2]));
            else if (g[0] === 3 && g.length === 3) { const p = position(b, g[1], g[2]); n.lat = p.lat; n.lon = p.lon; n.approx = p.approx || 0; if (p.time) n.at = p.time * 1000; }
            else if (g[0] === 5 && g.length === 3) heard = u32(b, g[1]);
          }
          if (!n.at && heard && n.lat != null) n.at = heard * 1000;
          return n.num ? { node: n } : null;
        }
        if (f[0] === 2 && f.length === 3) {   // packet
          const n = { num: 0 };
          let port = 0, payload = null, rx = 0;
          for (const g of fields(b, f[1], f[1] + f[2])) {
            if (g[0] === 1 && g.length === 3) n.num = u32(b, g[1]);
            else if (g[0] === 7 && g.length === 3) rx = u32(b, g[1]);
            else if (g[0] === 4 && g.length === 3) {
              for (const d of fields(b, g[1], g[1] + g[2])) {
                if (d[0] === 1 && d.length === 2) port = d[1];
                else if (d[0] === 2 && d.length === 3) payload = [d[1], d[2]];
              }
            }
          }
          if (!n.num || !payload) return null;
          if (port === 3) { const p = position(b, payload[0], payload[1]); n.lat = p.lat; n.lon = p.lon; n.approx = p.approx || 0; n.at = (p.time || rx || Date.now() / 1000) * 1000; }
          else if (port === 4) Object.assign(n, user(b, payload[0], payload[1]));
          else return null;
          return { node: n };
        }
      }
    } catch { /* a cut or unknown packet: skipped */ }
    return null;
  }
  function heardNode(n) {
    if (!n || !n.num || n.num === myNode) return;
    const o = nodes[n.num] || (nodes[n.num] = { num: n.num, name: "", short: "" });
    if (n.name) o.name = n.name.slice(0, 40);
    if (n.short) o.short = n.short.slice(0, 4);
    if (n.lat != null && n.lon != null && (n.lat || n.lon) && Math.abs(n.lat) <= 90 && Math.abs(n.lon) <= 180 && n.at && (!o.at || n.at >= o.at)) { o.lat = n.lat; o.lon = n.lon; o.at = n.at; o.approx = n.approx || 0; }
    if (shown.includes(o.num) && o.at) {
      const id = "m" + o.num.toString(16);
      if (take({ id, name: o.name || o.short || "Radio", lat: o.lat, lon: o.lon, at: o.at }, "radio")) { riders[id].num = o.num; riders[id].approx = o.approx || 0; changed(); }
    }
  }
  async function pullFrames() {
    try {
      const r = await call("frames");
      if (r && r.me) myNode = r.me;
      (r && r.list || []).forEach((s) => { const x = readFrame(Uint8Array.from(atob(s), (c) => c.charCodeAt(0))); if (x && x.me) myNode = x.me; else if (x) heardNode(x.node); });
      render();
    } catch {}
  }
  async function pullRiders() {
    try { const r = await call("riders"); let any = false; (r && r.list || []).forEach((x) => { if (take(x, "phone")) any = true; }); if (any) changed(); } catch {}
  }
  async function pullStatus() { try { status = Object.assign(status, await call("status")); } catch {} render(); }

  // ---------- before the phone's own Bluetooth question ----------
  // The phone's popup can't say why (Android shows only its own words): a short note first, once the phone hasn't
  // been asked yet (alex 2026-12-07). Continue goes on to the phone's question; Not now asks nothing.
  let btAsk = null;
  function askBt() {
    if (btAsk) return btAsk;
    btAsk = (async () => {
      try { status = Object.assign(status, await call("status")); } catch {}
      if (status.bt !== "ask") return true;
      return new Promise((done) => {
        const d = document.createElement("dialog");
        d.className = "nb nb-ask";
        d.innerHTML = `<h2>Use Bluetooth where there's no signal?</h2>
          <p>So your group can keep seeing each other where there's no cell signal, Trail Finder swaps locations over Bluetooth with your group's phones nearby. Locations are encrypted and never go to our server. Bluetooth is used only while you share with a group.</p>
          <p class="nb-note">Your phone will ask to allow it next.</p>
          <button type="button" class="nb-go" data-a="ok">Continue</button>
          <button type="button" class="nb-btn" data-a="no">Not now</button>`;
        let ok = false;
        d.addEventListener("click", (e) => { const b = e.target.closest("button[data-a]"); if (!b) return; ok = b.dataset.a === "ok"; d.close(); });
        d.addEventListener("close", () => { d.remove(); done(ok); });
        document.body.append(d);
        d.showModal();
      });
    })().finally(() => { btAsk = null; });
    return btAsk;
  }

  // ---------- turning it on and off ----------
  async function begin({ grp, lead, auto }) {
    const name = myName();
    if (!name) { if (!auto) { msg = "Type your name first: it's what your group sees."; render(); } return; }
    if (!(await askBt())) {
      // Not now: started by live location, it doesn't ask again for that group
      if (auto) { st.offGrp = grp; ls.set("nearby", st); }
      return;
    }
    // another group: the old group's riders go (the phone forgets them too)
    if (grp !== st.grp) { for (const id of Object.keys(riders)) if (riders[id].via !== "radio") delete riders[id]; }
    st = { on: true, grp, saver: !!st.saver, seen: Date.now(), auto: !!auto, lead: !!lead, id: myId() };
    ls.set("nearby", st);
    // the same group as live location, so it shows over the internet too when there is signal
    const all = ls.get("liveGroups", []) || [], old = all.find((g) => g && g.grp === grp), groups = all.filter((g) => g && g.grp !== grp);
    ls.set("liveGroups", [{ grp, at: Date.now(), ...(old && old.own ? { own: true } : {}) }, ...groups].slice(0, 5));   // keeps live.js's "own"
    try {
      const r = await call("start", { grp, id: st.id, name, saver: st.saver });
      status = Object.assign(status, r || {});
      if (status.bt === "off" || status.bt === "denied" || status.bt === "unsupported") { st.on = false; ls.set("nearby", st); }
      else if (lead) { const i = await call("invite", { open: true, name, grp }); status.invite = !!(i && i.open); }
    } catch { msg = "Couldn't start Bluetooth on this phone. Try again."; st.on = false; ls.set("nearby", st); }
    render(); syncCards(); changed();
  }
  async function end(quiet) {
    // stopped by hand during a live location share: don't start again by itself for that group
    const s = liveShare();
    st.on = false; st.auto = false; st.offGrp = !quiet && s ? s.grp : st.offGrp || ""; ls.set("nearby", st);
    try { status = Object.assign(status, await call("stop")); } catch {}
    if (!quiet && window.tfToast) window.tfToast("Stopped sharing with your group nearby");
    render(); syncCards();
  }
  function groupFor() { const s = liveShare(); return s ? s.grp : crew && CODE_RE.test(crew.grp) ? crew.grp : rand(16); }

  // ---------- for live.js (the group view) ----------
  function regroup(lat, lon) {
    if (!st.on || !isFinite(lat) || !isFinite(lon)) return Promise.resolve(false);
    return call("meet", { lat, lon }).then(() => true, () => false);
  }
  // The meeting spot taken back: the phones send "taken back" so the group's phones drop it too (ADV bug hunt G4, 2026-12-17).
  function unmeet() {
    if (!st.on) return Promise.resolve(false);
    return call("meet", {}).then(() => true, () => false);
  }
  function saver(on) {
    st.saver = !!on; ls.set("nearby", st);
    if (st.on) call("saver", { on: st.saver }).catch(() => {});
  }

  // ---------- where you are, for distances in the list ----------
  window.addEventListener("tf:you", (e) => { if (e.detail && !e.detail.compass && isFinite(e.detail.lat)) you = { lat: e.detail.lat, lon: e.detail.lon }; });
  function away(r) {
    if (!you) return "";
    const R = 6371e3, t = Math.PI / 180, dLat = (r.lat - you.lat) * t, dLon = (r.lon - you.lon) * t;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(you.lat * t) * Math.cos(r.lat * t) * Math.sin(dLon / 2) ** 2;
    const m = 2 * R * Math.asin(Math.sqrt(a));
    const y = Math.sin(dLon) * Math.cos(r.lat * t), x = Math.cos(you.lat * t) * Math.sin(r.lat * t) - Math.sin(you.lat * t) * Math.cos(r.lat * t) * Math.cos(dLon);
    const dir = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(((Math.atan2(y, x) / t + 360) % 360) / 45) % 8];
    return m < 1000 ? `${Math.round(m / 10) * 10} m ${dir}` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km ${dir}`;
  }
  const mins = (ms) => { const m = Math.max(0, Math.round(ms / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
  // "4 min ago" in the page's language (a number in it can't go through the French word list)
  const ago = (ms) => (window.tfLang && window.tfLang.lang === "fr" ? `il y a ${mins(ms)}` : `${mins(ms)} ago`);
  const initials = (n) => { const w = String(n || "").trim().split(/\s+/).filter(Boolean); return ((w[0] || "?")[0] + (w.length > 1 ? w[w.length - 1][0] : (w[0] || "")[1] || "")).toUpperCase(); };

  // ---------- the dialog ----------
  const css = document.createElement("style");
  css.textContent = `
dialog.nb { border: 1px solid var(--line); border-radius: 16px; background: var(--panel); color: var(--fg); padding: 16px; width: min(440px, calc(100vw - 32px)); max-height: min(82dvh, 680px); overflow: auto; box-sizing: border-box; box-shadow: 0 10px 40px rgba(0,0,0,.3); font: inherit; }
dialog.nb::backdrop { background: rgba(0,0,0,.4); }
dialog.nb h2 { margin: 0 0 4px; font-family: var(--font-display); font-size: 1.25rem; padding-right: 36px; }
dialog.nb h3 { margin: 16px 0 4px; font-size: .74rem; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
dialog.nb .nb-x { position: absolute; top: 10px; right: 10px; font: inherit; font-size: 1.1rem; width: 36px; height: 36px; border-radius: 50%; border: 1px solid var(--line); background: transparent; color: var(--fg); cursor: pointer; }
dialog.nb p { margin: 6px 0; line-height: 1.35; }
dialog.nb .nb-note { color: var(--muted); font-size: .84rem; }
dialog.nb .nb-err { color: var(--err, #c0392b); font-weight: 700; }
dialog.nb label { display: block; font-weight: 700; font-size: .85rem; margin: 10px 0 4px; }
dialog.nb input { font: inherit; font-size: 16px; width: 100%; box-sizing: border-box; padding: 9px 10px; border-radius: 10px; border: 1px solid var(--line); background: var(--bg); color: var(--fg); }
dialog.nb .nb-go { display: block; width: 100%; margin-top: 12px; font: inherit; font-weight: 800; padding: 12px; border-radius: 12px; border: 0; background: var(--cta); color: var(--cta-fg); cursor: pointer; }
dialog.nb .nb-btn { display: block; width: 100%; margin-top: 8px; font: inherit; font-weight: 700; padding: 11px; border-radius: 12px; border: 1px solid var(--line); background: var(--chip, transparent); color: var(--fg); cursor: pointer; text-align: center; }
dialog.nb .nb-btn.sm { display: inline-block; width: auto; padding: 6px 12px; margin: 0; font-size: .85rem; }
dialog.nb .nb-stop { color: var(--err, #c0392b); }
dialog.nb .nb-on { display: flex; align-items: center; gap: 8px; font-weight: 800; color: var(--ink-ok, #2b8a3e); }
dialog.nb .nb-on::before { content: ""; width: 10px; height: 10px; border-radius: 50%; background: #2b8a3e; }
dialog.nb ul { list-style: none; margin: 0; padding: 0; }
dialog.nb li { display: flex; align-items: center; gap: 10px; padding: 8px 2px; border-top: 1px solid var(--line); }
dialog.nb li > span { flex: 1; min-width: 0; }
dialog.nb li small { display: block; color: var(--muted); font-size: .8rem; }
dialog.nb li small.nb-lost, dialog.nb .nb-lost { color: var(--err, #c0392b); font-weight: 700; }
dialog.nb .nb-tag { flex: none; width: 34px; height: 34px; border-radius: 50%; background: #1c7ed6; color: #fff; font: 800 13px/34px system-ui, sans-serif; text-align: center; }
dialog.nb .nb-tag.lost { background: #c92a2a; }
dialog.nb .nb-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 10px; }
dialog.nb .nb-sw { appearance: none; -webkit-appearance: none; flex: none; width: 46px; height: 28px; border-radius: 14px; background: var(--sw-off, var(--line)); position: relative; cursor: pointer; margin: 0; padding: 0; border: 0; }
dialog.nb .nb-sw::after { content: ""; position: absolute; top: 3px; left: 3px; width: 22px; height: 22px; border-radius: 50%; background: #fff; transition: left .15s; }
dialog.nb .nb-sw:checked { background: #2f8a3e; }
dialog.nb .nb-sw:checked::after { left: 21px; }`;
  document.head.append(css);

  let dlg = null;
  function open() {
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.className = "nb";
      dlg.addEventListener("click", onClick);
      dlg.addEventListener("change", onChange);
      dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
      dlg.addEventListener("close", () => { if (looking) { looking = false; call("look", { on: false }).catch(() => {}); } });
      document.body.append(dlg);
    }
    msg = "";
    render(true);
    if (!dlg.open) dlg.showModal();
    if (NATIVE) { pullStatus(); pullRiders(); pullFrames(); }
  }

  function btProblem() {
    const s = status.bt;
    if (s === "off") return "Bluetooth is off on this phone. Turn it on, then try again.";
    if (s === "denied") return /Android/i.test(navigator.userAgent)
      ? "Trail Finder isn't allowed to use nearby devices. Allow it in Settings > Apps > Trail Finder > Permissions."
      : "Trail Finder isn't allowed to use Bluetooth. Allow it in Settings > Trail Finder.";
    if (s === "unsupported") return "This phone has no Bluetooth that Trail Finder can use.";
    return "";
  }
  function riderRows() {
    const rs = list().sort((a, b) => b.at - a.at);
    if (!rs.length) return `<p class="nb-note">Nobody heard yet. Phones in your group show here once they're within Bluetooth reach, usually a few hundred metres or less.</p>`;
    const now = Date.now();
    return `<ul>${rs.map((r) => {
      const lost = now - r.at > LOST_MS, far = away(r);
      const when = lost ? `<small class="nb-lost"><span>No contact for</span> <span>${mins(now - r.at)}</span></small>`
        : `<small><span>Last contact</span> <span>${now - r.at < 60000 ? "under a minute ago" : ago(now - r.at)}</span></small>`;
      const bits = [far && `<span>${esc(far)}</span>`, r.battery != null && `<span>Battery</span> <span>${r.battery}%</span>`,
        r.via === "radio" ? (r.approx > 50 ? `<span>radio, rounded to about</span> <span>${r.approx >= 1000 ? (r.approx / 1000).toFixed(1) + " km" : r.approx + " m"}</span>` : "<span>radio</span>") : r.hops ? "<span>passed on by another phone</span>" : ""].filter(Boolean);
      return `<li><span class="nb-tag${lost ? " lost" : ""}" aria-hidden="true">${esc(initials(r.name))}</span><span><b>${esc(r.name || "Rider")}</b>${when}${bits.length ? `<small>${bits.join(" · ")}</small>` : ""}</span>
        <button type="button" class="nb-btn sm" data-a="see" data-id="${esc(r.id)}">See</button></li>`;
    }).join("")}</ul>`;
  }
  function radioHtml() {
    if (!NATIVE) return "";
    let h = `<h3>Meshtastic radio</h3>`;
    if (status.radioId) {
      const word = status.radio === "linked" ? "Linked" : status.radio === "lost" ? "Out of reach: links again by itself when it's back" : "Linking…";
      h += `<p><b>${esc(status.radioName || "Your radio")}</b><br><span class="nb-note">${word}</span></p>`;
      const heard = Object.values(nodes).filter((n) => n.at && n.num !== myNode).sort((a, b) => b.at - a.at).slice(0, 20);
      if (heard.length) {
        h += `<p class="nb-note">Radios heard: turn on the ones in your group to see them with the others.</p><ul>${heard.map((n) => `<li><span class="nb-tag" aria-hidden="true">${esc((n.short || initials(n.name)).slice(0, 4))}</span><span><b>${esc(n.name || n.short || "Radio")}</b><small><span>Last heard</span> <span>${ago(Date.now() - n.at)}</span></small></span><input type="checkbox" class="nb-sw" data-node="${n.num}" aria-label="${esc(n.name || "Radio")}"${shown.includes(n.num) ? " checked" : ""}></li>`).join("")}</ul>`;
      }
      h += `<button type="button" class="nb-btn" data-a="forget-radio">Unlink this radio</button>`;
    } else if (finding) {
      h += `<p class="nb-note">Looking for radios nearby…</p>`;
    } else if (radioList) {
      h += radioList.length ? `<p class="nb-note">Tap your radio:</p><ul>${radioList.map((r) => `<li><span><b>${esc(r.name)}</b></span><button type="button" class="nb-btn sm" data-a="use-radio" data-id="${esc(r.id)}" data-name="${esc(r.name)}">Link</button></li>`).join("")}</ul>`
        : `<p class="nb-note">No radio found. Turn it on, keep it close to the phone, and close the Meshtastic app if it's linked there.</p>`;
      h += `<button type="button" class="nb-btn" data-a="find-radio">Look again</button>`;
    } else {
      h += `<p class="nb-note">Got a Meshtastic radio? Positions can reach several kilometres between radios, with no signal. Link yours to see your group's radios here.</p><button type="button" class="nb-btn" data-a="find-radio">Link my radio</button>`;
    }
    return h;
  }
  function satHtml() {
    return `<h3>Satellite messengers</h3>
      <p class="nb-note">Riders with a Garmin inReach, ZOLEO or similar can save their map share link here. It opens their own map page, which needs signal on this phone.</p>
      ${sats.length ? `<ul>${sats.map((s, i) => `<li><span><b>${esc(s.name)}</b><small>${esc(hostOf(s.url))}</small></span><button type="button" class="nb-btn sm" data-a="sat-open" data-i="${i}">Open map</button><button type="button" class="nb-btn sm" data-a="sat-del" data-i="${i}" aria-label="Remove">✕</button></li>`).join("")}</ul>` : ""}
      <details><summary class="nb-note" style="cursor:pointer;margin-top:6px">Add a map share link</summary>
        <label for="nbSatName">Name</label><input id="nbSatName" maxlength="40" placeholder="Who carries it">
        <label for="nbSatUrl">Web address</label><input id="nbSatUrl" type="url" inputmode="url" placeholder="https://share.garmin.com/…">
        <button type="button" class="nb-btn" data-a="sat-add">Save the link</button></details>`;
  }
  const hostOf = (u) => { try { return new URL(u).host.replace(/^www\./, ""); } catch { return ""; } };

  function render(full) {
    if (!dlg || (!dlg.open && !full)) return;
    if (!full && document.activeElement && document.activeElement.closest && document.activeElement.closest("dialog.nb input:not([type=checkbox])")) return;
    const sport = sportNow(), word = sport === "hike" ? "hike" : sport === "ski" ? "ski" : "ride";
    let h = `<button type="button" class="nb-x" data-a="close" aria-label="Close">✕</button><h2>Group with no signal</h2>`;
    if (!NATIVE) {
      h += `<p>In the Trail Finder iPhone and Android apps, phones in your group swap where they are over Bluetooth when there's no cell signal, and can link a Meshtastic radio.</p>
        <p class="nb-note">${APP ? "Update the app to the newest version to use it." : "On this website, use Share my live location: it needs signal."}</p>`;
      h += satHtml();
    } else if (st.on) {
      const prob = btProblem();
      h += `<p class="nb-on">Sharing with your group nearby</p>
        <p class="nb-note"><span>Phones in reach</span>: <span>${status.phones || 0}</span></p>
        ${status.fix == null || status.fix < 0 ? `<p class="nb-err">Your own position isn't going out yet: waiting for the phone's location. Check that Trail Finder may use your location.</p>`
          : status.fix > 300 ? `<p class="nb-err">Your phone hasn't had a new location for a few minutes, so your group sees an older spot.</p>` : ""}
        <p class="nb-note">Your location is encrypted for phones that have this group's code, and is shared only while this is on.</p>
        ${prob ? `<p class="nb-err">${esc(prob)}</p>` : ""}${msg ? `<p class="nb-err">${esc(msg)}</p>` : ""}
        <h3>Your group</h3>${riderRows()}
        <button type="button" class="nb-btn" data-a="invite">${status.invite ? "Anyone nearby with Trail Finder can join now (3 min)" : "Let others nearby join"}</button>
        ${crew && crew.grp === st.grp ? `<p class="nb-note">This is your saved crew: next time, one tap starts it.</p>` : `<button type="button" class="nb-btn" data-a="crew">Save this group as my crew</button>`}
        <div class="nb-row"><span><b>Battery saver</b><small class="nb-note" style="display:block">Updates about every 30 s instead of 10 s, with a less exact position</small></span><input type="checkbox" class="nb-sw" data-a="saver" aria-label="Battery saver"${st.saver ? " checked" : ""}></div>
        <button type="button" class="nb-btn nb-stop" data-a="stop">Stop sharing</button>`;
      h += radioHtml() + satHtml();
    } else {
      const prob = btProblem();
      h += `<p>Phones in your group swap where they are over Bluetooth, with no cell signal, and pass on the others they heard. Each rider's last known spot and time stay on the map.</p>
        <p class="nb-note">Bluetooth usually reaches a few hundred metres or less, and terrain cuts it, so positions can be late or missing. It isn't an emergency service and can't promise to find anyone.</p>
        ${prob ? `<p class="nb-err">${esc(prob)}</p>` : ""}${msg ? `<p class="nb-err">${esc(msg)}</p>` : ""}
        <label for="nbName">Your name</label><input id="nbName" maxlength="24" autocomplete="given-name" placeholder="What your group sees" value="${esc(myName())}">`;
      if (looking) {
        h += `<h3>Groups nearby</h3>${invites.length ? `<ul>${invites.map((v) => `<li><span class="nb-tag" aria-hidden="true">${esc(initials(v.name))}</span><span><b>${esc(v.name)}</b></span><button type="button" class="nb-btn sm" data-a="join" data-peer="${esc(v.peer)}">Join</button></li>`).join("")}</ul>`
          : `<p class="nb-note">Looking… Ask someone in the group to tap Let others nearby join (or the leader to tap Start a group ${word}), and keep the phones close.</p>`}
          <button type="button" class="nb-btn" data-a="look-off">Cancel</button>`;
      } else {
        if (crew && CODE_RE.test(crew.grp)) h += `<button type="button" class="nb-go" data-a="crew-go">Start with my crew</button>`;
        h += `<button type="button" class="${crew ? "nb-btn" : "nb-go"}" data-a="lead">Start a group ${word}</button>
          <p class="nb-note">Starting lets anyone nearby with Trail Finder join your group for 3 minutes.</p>
          <button type="button" class="nb-btn" data-a="look">Join a group nearby</button>`;
      }
      h += radioHtml() + satHtml();
    }
    const keep = {};
    dlg.querySelectorAll("input:not([type=checkbox])").forEach((i) => { keep[i.id] = i.value; });
    const det = dlg.querySelector("details"), detOpen = det && det.open;
    dlg.innerHTML = h;
    Object.keys(keep).forEach((id) => { const i = dlg.querySelector("#" + id); if (i && keep[id]) i.value = keep[id]; });
    if (detOpen && dlg.querySelector("details")) dlg.querySelector("details").open = true;
    if (window.tfLineify) window.tfLineify(dlg);
  }
  function nameTyped() {
    const i = dlg && dlg.querySelector("#nbName");
    if (i && i.value.trim()) ls.set("liveName", i.value.trim().slice(0, 40));
  }
  async function onClick(e) {
    const b = e.target.closest("button[data-a]");
    if (!b) return;
    const a = b.dataset.a;
    if (a === "close") { dlg.close(); return; }
    nameTyped();
    msg = "";
    if (a === "lead") begin({ grp: groupFor(), lead: true });
    else if (a === "crew-go") begin({ grp: crew.grp });
    else if (a === "look") {
      if (!myName()) { msg = "Type your name first: it's what your group sees."; render(); return; }
      if (!(await askBt())) return;
      looking = true; invites = []; render();
      try { const r = await call("look", { on: true }); if (r && r.bt === "denied") { status.bt = "denied"; looking = false; } } catch { looking = false; }
      render();
    } else if (a === "look-off") { looking = false; call("look", { on: false }).catch(() => {}); render(); }
    else if (a === "join") {
      b.disabled = true;
      try {
        const r = await call("join", { peer: b.dataset.peer });
        looking = false; call("look", { on: false }).catch(() => {});
        if (r && CODE_RE.test(r.grp || "")) {
          await begin({ grp: r.grp });
          if (window.tfToast) window.tfToast("You joined the group");
        }
      } catch { msg = "Couldn't reach that phone. Move closer and try again."; render(); }
    } else if (a === "invite") {
      const r = await call("invite", { open: true, name: myName(), grp: st.grp }).catch(() => null);
      status.invite = !!(r && r.open); render();
    } else if (a === "crew") {
      crew = { grp: st.grp, at: Date.now() };
      ls.set("nearbyCrew", crew); render();
    } else if (a === "stop") end();
    else if (a === "see") {
      const r = riders[b.dataset.id], map = window.tfLeaflet;
      if (r && map) { dlg.close(); map.setView([r.lat, r.lon], Math.max(map.getZoom(), 15)); }
    } else if (a === "find-radio") {
      if (!(await askBt())) return;
      finding = true; radioList = null; render();
      try { const r = await call("radios"); radioList = (r && r.list) || []; if (r && r.bt === "denied") status.bt = "denied"; } catch { radioList = []; }
      finding = false; render();
    } else if (a === "use-radio") {
      try { status = Object.assign(status, await call("radio", { id: b.dataset.id })); status.radioName = status.radioName || b.dataset.name; } catch {}
      radioList = null; render();
    } else if (a === "forget-radio") {
      try { status = Object.assign(status, await call("radio", { id: "" })); } catch {}
      nodes = {}; render();
    } else if (a === "sat-add") {
      const n = dlg.querySelector("#nbSatName").value.trim().slice(0, 40), u = dlg.querySelector("#nbSatUrl").value.trim();
      let url = "";
      try { const x = new URL(/^https?:\/\//i.test(u) ? u : "https://" + u); if (x.protocol === "https:" && /\./.test(x.host)) url = x.href; } catch {}
      if (!n || !url) { msg = "Type a name and the full link from the messenger's share page."; render(true); return; }
      sats = [...sats.filter((s) => s.url !== url), { name: n, url }].slice(0, 10); ls.set("nearbySat", sats); render(true);
    } else if (a === "sat-open") { const s = sats[+b.dataset.i]; if (s) window.open(s.url, "_blank", "noopener"); }
    else if (a === "sat-del") { sats.splice(+b.dataset.i, 1); ls.set("nearbySat", sats); render(true); }
  }
  function onChange(e) {
    const t = e.target;
    if (t.dataset.a === "saver") saver(t.checked);
    else if (t.dataset.node) {
      const n = +t.dataset.node;
      shown = t.checked ? [...new Set([...shown, n])] : shown.filter((x) => x !== n);
      ls.set("nearbyRadios", shown);
      if (t.checked && nodes[n]) heardNode(nodes[n]);
      changed();
    }
  }

  // ---------- the cards on the Ride page (index.html) ----------
  function syncCards() {
    document.querySelectorAll('.hub-card[data-hub="nearby"] small').forEach((s) => { s.textContent = st.on ? "On now: tap to see your group or stop" : "Phones and radios share over Bluetooth"; });
  }

  // ---------- native events ----------
  if (NATIVE) {
    C.addListener("TrailMesh", "riders", (d) => { let any = false; (d && d.list || []).forEach((x) => { if (take(x, "phone")) any = true; }); if (any) changed(); });
    C.addListener("TrailMesh", "status", (d) => { status = Object.assign(status, d || {}); render(); });
    C.addListener("TrailMesh", "invites", (d) => { invites = (d && d.list) || []; render(); });
    C.addListener("TrailMesh", "frames", () => pullFrames());
    // On again after the app was closed: the phone carries on sharing with the same group
    // On again after the app was closed, only within 12 h of the last time it ran (a share forgotten on Saturday stays
    // off on Tuesday: the rider turns it on again)
    if (st.on && !(Date.now() - (st.seen || 0) < 12 * 3600000)) { st.on = false; ls.set("nearby", st); }
    if (st.on && CODE_RE.test(st.grp || "")) call("start", { grp: st.grp, id: st.id || myId(), name: myName() || "Rider", saver: !!st.saver }).then((r) => { status = Object.assign(status, r || {}); }, () => {});
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { pullRiders(); pullFrames(); pullStatus(); } });
    setInterval(() => {
      if (st.on && Date.now() - (st.seen || 0) > 600000) { st.seen = Date.now(); ls.set("nearby", st); }   // still on: for the 12 h rule
      if (document.visibilityState === "visible" && (st.on || status.radioId)) { pullRiders(); if (dlg && dlg.open) pullStatus(); }
    }, 10000);
    setTimeout(() => { pullStatus(); pullFrames(); }, 1500);
    // Live location on (with signal) turns Bluetooth on too, with the same group, so a ride that goes into a
    // no-signal zone carries on without a gap (alex 2026-12-07). It stops with live location if it started that way.
    let autoBusy = false;
    let lastLive = null;   // the share seen at the last look: tells a stop by hand from the picked time running out
    const follow = () => {
      if (autoBusy) return;
      const s = liveShare(), seen = lastLive;
      lastLive = s;
      if (s && !st.on && st.offGrp !== s.grp && !/^(denied|off|unsupported)$/.test(status.bt || "")) {
        autoBusy = true; begin({ grp: s.grp, lead: false, auto: true }).finally(() => { autoBusy = false; });
      } else if (st.on && st.auto && (!s || s.grp !== st.grp)) {
        // The time picked for the group ride ran out: said, so it doesn't stop with no word (ADV bug hunt G5, 2026-12-17)
        const ran = !s && seen && seen.grp === st.grp && seen.until <= Date.now() + 5000;
        autoBusy = true; end(true).finally(() => { autoBusy = false; if (ran && window.tfToast) window.tfToast("Group ride time is up: sharing over Bluetooth stopped too"); });
      }
    };
    setInterval(follow, 3000);
    setTimeout(follow, 2000);
  }
  prune();
  if (list().length) setTimeout(changed, 1000);

  window.tfNearby = { open, riders: list, regroup, unmeet, saver, on: () => st.on, grp: () => (st.on && CODE_RE.test(st.grp || "") ? st.grp : ""), id: () => (st.on && st.id ? st.id : myId()), lead: () => !!(st.on && st.lead), readFrame };
})();
