// Trail condition reports from riders: quick dated "dry / tacky / muddy / trees down / snow / closed" notes on a trail.
// "Closed" (2026-10-24) needs supabase/trail-reports-closed.sql run once; closures.js pins closed and trees-down reports.
// Anyone can read them; posting needs the optional sign-in (account.js), to keep spam out.
// Stored in the Supabase table trail_reports (see supabase/trail-reports.sql).
// index.html calls tfReports.show(trail) when a trail's detail panel opens.
(() => {
  const acct = window.tfAccount;
  if (!acct || !acct.enabled) return;

  const KINDS = {
    dry: { icon: "☀️", label: "Dry" },
    tacky: { icon: "🤎", label: "Tacky, loamy" },
    muddy: { icon: "💧", label: "Muddy" },
    trees_down: { icon: "🌲", label: "Trees down" },
    snow: { icon: "❄️", label: "Snow" },
    closed: { icon: "🚧", label: "Closed" },
  };
  const LIST_DAYS = 90;       // reports listed in a trail's details
  const DAY = 86400000;

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // By calendar day, as status.js (MTB bug hunt P9, 2026-12-17: a report from 11 PM yesterday read "today" on the card
  // the next morning). Dates in the page's language (P12).
  const loc = () => (window.tfLang && window.tfLang.lang === "fr" ? "fr-CA" : "en-CA");
  const when = (iso) => {
    const d = new Date(iso), a = new Date(d), b = new Date(); a.setHours(0, 0, 0, 0); b.setHours(0, 0, 0, 0);
    const days = Math.max(0, Math.round((b - a) / DAY));
    const date = d.toLocaleDateString(loc(), { month: "short", day: "numeric" });
    const ago = days < 1 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
    return `${ago} · ${date}${days < 2 ? " " + d.toLocaleTimeString(loc(), { hour: "numeric", minute: "2-digit" }) : ""}`;
  };
  const kind = (c) => KINDS[c] || { icon: "•", label: c };

  const css = document.createElement("style");
  css.textContent = `
.rep-lead { margin: 8px 0 0; padding: 8px 11px; border-radius: 10px; border: 1px solid #f5a524; background: color-mix(in srgb, #f5a524 10%, transparent); font-size: .9rem; }
.rep-list { list-style: none; margin: 0 0 10px; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.rep-list li { display: flex; gap: 8px; align-items: flex-start; padding: 7px 9px; border: 1px solid var(--line); border-radius: 9px; }
.rep-list .rep-ico { font-size: 1.1rem; line-height: 1.3; }
.rep-list .rep-del { margin-left: auto; font-size: .8rem; }
.rep-pick { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.rep-pick button { font: inherit; font-weight: 600; padding: 6px 10px; border-radius: 999px; border: 1px solid var(--line); background: var(--chip); color: var(--fg); cursor: pointer; }
.rep-pick button[aria-pressed="true"] { background: var(--accent); color: var(--accent-fg, #fff); border-color: transparent; }
.rep-pick button { min-height: 40px; }
.rep-how { margin: 0 0 6px; }
.rep-form input { width: 100%; box-sizing: border-box; font: inherit; padding: 8px 10px; border: 1px solid var(--line); border-radius: 9px; background: var(--bg); color: var(--fg); margin-bottom: 8px; }
.rep-form .rep-send { font: inherit; font-weight: 600; padding: 8px 14px; border-radius: 9px; border: 0; background: var(--accent); color: var(--accent-fg, #fff); cursor: pointer; }
.rep-form .rep-send:disabled { opacity: .5; cursor: default; }`;
  document.head.appendChild(css);

  // ---------- trail details section ----------
  let current = null;   // the trail whose details are open
  async function show(t) {
    current = t;
    const box = document.getElementById("reports");
    if (!box) return;
    await acct.load();
    const type = t.osmType || "way";
    if (current !== t) return;
    if (!acct.client) {
      // No signal but signed in on this phone: reports can still be made, and post later.
      if (!navigator.onLine && acct.savedSession) { box.classList.remove("muted"); box.innerHTML = `<p class="muted">No signal, so other riders' reports can't load.</p>` + formHtml(t, type); wireForm(box, t, type); }
      else box.textContent = "Trail reports aren't available right now.";
      return;
    }
    const since = new Date(Date.now() - LIST_DAYS * DAY).toISOString();
    let { data, error } = await acct.client.from("trail_reports").select("id, user_id, condition, note, created_at")
      .eq("osm_type", type).eq("osm_id", t.id).gte("created_at", since).order("created_at", { ascending: false }).limit(30);
    if (current !== t || !document.body.contains(box)) return;
    box.classList.remove("muted");
    const me = acct.user ? acct.user.id : null;
    // Hide this rider (moderation.js): their reports drop out here; a line says how many and brings them back.
    const mod = window.tfMod, kept = !error && mod ? mod.filter(data) : { rows: data || [], n: 0 };
    if (!error) data = kept.rows;
    const list = error ? `<p class="muted">Couldn't load reports right now. Try again in a moment.</p>`
      : !data.length ? `<p class="muted">No reports in the last ${LIST_DAYS} days. Rode it lately? Tell other riders how it was.</p>`
      : `<ul class="rep-list">${data.map((r) => { const k = kind(r.condition); return `<li><span class="rep-ico" aria-hidden="true">${k.icon}</span><div><strong>${esc(k.label)}</strong> <span class="muted">${esc(when(r.created_at))}${r.user_id === me ? " · you" : ""}</span>${r.note ? `<div>${esc(r.note)}</div>` : ""}${mod ? mod.buttons("report", r.id, r.user_id) : ""}</div>${r.user_id === me ? `<button type="button" class="linkish rep-del" data-id="${r.id}">Delete</button>` : ""}</li>`; }).join("")}</ul>`;
    const form = me ? formHtml(t, type)
      : `<p><button type="button" class="linkish rep-signin">Sign in to post a report</button> <span class="muted">(reading reports needs no account)</span></p>`;
    box.innerHTML = (window.tfMod ? window.tfMod.hiddenLine(kept.n) : "") + list + form;
    // A fresh report of Closed, Snow or Trees down (last 3 days) shows under the trail's name too, not only down here
    // (Fable MTB review 2026-12-04: the card still opened with "Prime loam" and Ride it).
    const card = box.parentElement, head = card && card.querySelector(".d-head");
    if (card) card.querySelectorAll(".rep-lead").forEach((x) => x.remove());
    const hot = !error && data.find((r) => /^(closed|snow|trees_down)$/.test(r.condition) && Date.now() - Date.parse(r.created_at) < 3 * DAY);
    if (hot && head) {
      const n = data.filter((r) => r.condition === hot.condition && Date.now() - Date.parse(r.created_at) < 3 * DAY).length;
      head.insertAdjacentHTML("afterend", `<p class="rep-lead" role="note"><b>Rider report: ${esc(kind(hot.condition).label)}</b><span>, ${esc(when(hot.created_at).split(" · ")[0])} (${n === 1 ? "one rider" : `${n} riders`}, not checked)</span></p>`);
    }

    box.querySelectorAll(".rep-del").forEach((b) => b.addEventListener("click", async () => {
      b.disabled = true;
      const { error: e } = await acct.client.from("trail_reports").delete().eq("id", +b.dataset.id);
      if (e) { b.disabled = false; b.textContent = "Couldn't delete"; return; }
      show(t);
    }));
    const signIn = box.querySelector(".rep-signin");
    if (signIn) signIn.addEventListener("click", () => { const b = document.querySelector(".acct-btn"); if (b) b.click(); });
    if (me) wireForm(box, t, type);
  }
  // One tap posts (alex, from other trail apps): type a note first if you want one. With no signal it waits on the
  // phone and posts when you're back online.
  function formHtml(t, type) {
    const waiting = queue().filter((q) => q.osm_type === type && q.osm_id === t.id);
    return `<div class="rep-form"><p class="muted rep-how">How was it? One tap posts it${navigator.onLine ? "" : " when you're back online"}.</p><p class="muted rep-who">Everyone can read your report (never your name or email).</p>
        <input type="text" maxlength="280" placeholder="Optional note first, like “big cedar down below the bridge”">
        <div class="rep-pick" role="group" aria-label="How was it?">${Object.entries(KINDS).map(([c, k]) => `<button type="button" data-c="${c}">${k.icon} ${esc(k.label)}</button>`).join("")}</div>
        <span class="muted rep-msg" role="status">${waiting.length ? `${waiting.length} report${waiting.length > 1 ? "s" : ""} waiting for signal to post.` : ""}</span></div>`;
  }
  function wireForm(box, t, type) {
    const note = box.querySelector(".rep-form input"), msg = box.querySelector(".rep-msg");
    box.querySelectorAll(".rep-pick button").forEach((b) => b.addEventListener("click", async () => {
      box.querySelectorAll(".rep-pick button").forEach((x) => { x.disabled = true; x.setAttribute("aria-pressed", String(x === b)); });
      msg.textContent = "Posting…";
      const mid = t.geom[Math.floor(t.geom.length / 2)], p = Array.isArray(mid) ? mid : [mid.lat, mid.lng];
      const name = t.tags && (t.tags.name || t.tags["mtb:name"]);
      const row = { osm_type: type, osm_id: t.id, trail_name: name ? String(name).slice(0, 120) : null,
        lat: p[0], lon: p[1], condition: b.dataset.c, note: note.value.trim().slice(0, 280) || null };
      const r = await post(row);
      if (r === "queued") { msg.textContent = "No signal: saved on this phone, it posts when you're back online."; note.value = ""; box.querySelectorAll(".rep-pick button").forEach((x) => { x.disabled = false; }); return; }
      if (r) {
        msg.textContent = b.dataset.c === "closed" && /check constraint|violates/i.test(r) ? "Closed reports can't be posted yet. Pick another one, or add a note." : "Couldn't post the report. Try again in a moment.";
        box.querySelectorAll(".rep-pick button").forEach((x) => { x.disabled = false; });
        return;
      }
      show(t);
    }));
  }

  // ---------- reports made with no signal ----------
  // tf:repQueue (this device): rows to post, each with the time it was made. Posted when the phone is online and signed in.
  const QKEY = "tf:repQueue";
  function queue() { try { const v = JSON.parse(localStorage.getItem(QKEY) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } }
  const putQueue = (q) => { try { if (q.length) localStorage.setItem(QKEY, JSON.stringify(q)); else localStorage.removeItem(QKEY); } catch {} };
  const offlineErr = (e) => !navigator.onLine || /fetch|network|load failed/i.test(String(e && (e.message || e)));
  // Returns null when posted, "queued" when kept for later, or the error message.
  async function post(row) {
    if (!navigator.onLine) { putQueue([...queue(), { ...row, made: Date.now() }]); return "queued"; }
    try {
      const { error: e } = await acct.client.from("trail_reports").insert(row);
      if (!e) return null;
      if (offlineErr(e)) { putQueue([...queue(), { ...row, made: Date.now() }]); return "queued"; }
      return e.message;
    } catch (e) {
      if (offlineErr(e)) { putQueue([...queue(), { ...row, made: Date.now() }]); return "queued"; }
      return e.message || String(e);
    }
  }
  let flushing = false;
  async function flush() {
    if (flushing || !queue().length || !navigator.onLine) return;
    flushing = true;   // before the wait: the timer and the account's ready event both got in, and posted it twice (M15)
    try {
      await acct.load();
      if (!acct.client || !acct.user) return;
      await flushNow();
    } finally { flushing = false; }
    if (current && document.getElementById("reports")) show(current);
  }
  // A report over a day old when it can go up is left out: it would show as today's (the server dates it) and a
  // "Closed" from days ago would lead the trail's card as new (MTB bug hunt 2026-12-15, M14).
  const QUEUE_MAX_MS = 24 * 3600e3;
  async function flushNow() {
    const q = queue().filter((x) => Date.now() - x.made < QUEUE_MAX_MS);
    const left = [];
    for (const { made, ...row } of q) {
      // Say how long ago it was, since the report goes up later than the ride.
      const late = Date.now() - made > 30 * 60000 ? `(from ${new Date(made).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}) ` : "";
      try {
        const { error: e } = await acct.client.from("trail_reports").insert({ ...row, note: late || row.note ? (late + (row.note || "")).trim().slice(0, 280) : null });
        if (e && (offlineErr(e) || /busy/.test(e.message))) left.push({ made, ...row });   // busy: account-limits.sql, try again later
      } catch { left.push({ made, ...row }); }
    }
    putQueue(left);
  }
  window.addEventListener("online", flush);
  window.addEventListener("tf:account", flush);
  setTimeout(flush, 3000);

  window.tfReports = { show, when };   // when: for the phone test (MTB bug hunt P9)
  document.addEventListener("tf:modchange", () => { if (current && document.getElementById("reports")) show(current); });
  window.addEventListener("tf:account", () => { if (current && document.getElementById("reports")) show(current); });
})();
