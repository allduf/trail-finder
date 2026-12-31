// Rider grades: riders give any MTB trail their own difficulty grade (green, blue, black, double black, pro line),
// and the app shows what riders say. Anyone sees the grades; giving one needs the optional sign-in (account.js).
// Stored in the Supabase table trail_grades, one grade per rider per trail piece (see supabase/trail-grades.sql).
// The counts for the whole map load once (view trail_grade_counts, kept on this device for the next visit), so every
// trail's riders' grade is known without opening it. A trail with no rating on OpenStreetMap or in open data takes
// the riders' grade before a slope estimate (ratings.js rate()).
// index.html calls tfGrades.show(trail) when a trail's detail panel opens; "tf:grades" fires when the counts change.
(() => {
  const LEVELS = ["green", "blue", "black", "dbl", "pro"];
  const LABEL = { green: "Green", blue: "Blue", black: "Black", dbl: "Double black", pro: "Pro line" };
  const SYM = { green: "●", blue: "■", black: "◆", dbl: "◆◆", pro: "▲" };
  const CACHE = "tf:gradeCounts", QKEY = "tf:gradeQueue";
  const MAX_SEGS = 60;   // a joined trail's pieces all take the rider's grade

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const lsGet = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
  const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const keyOf = (type, id) => (type === "relation" ? "r" : "w") + id;

  // counts: "w123" -> { green: 2, black: 1 }
  let counts = new Map(Object.entries(lsGet(CACHE) || {}));
  const changed = () => {
    if (window.tfRatings && window.tfRatings.changed) window.tfRatings.changed();
    window.dispatchEvent(new Event("tf:grades"));
  };

  // What riders say about one trail piece: { d, n, by } (d = the middle grade of all riders' grades, harder on a tie), or null.
  function of(id, type) {
    const c = counts.get(keyOf(type || "way", Number(String(id).replace(/^\D+/, ""))));
    if (!c) return null;
    const all = LEVELS.flatMap((l) => Array(c[l] || 0).fill(l));
    if (!all.length) return null;
    return { d: all[all.length >> 1], n: all.length, by: c };
  }
  const byText = (g) => LEVELS.filter((l) => g.by[l]).map((l) => `${g.by[l]} ${LABEL[l].toLowerCase()}`).join(", ");
  // For ratings.js: the riders' grade as a rating.
  function rating(id, mapped) {
    const g = of(id);
    if (!g) return null;
    return { d: g.d, src: "riders", why: `Graded ${LABEL[g.d].toLowerCase()} by ${g.n === 1 ? "1 rider" : `${g.n} riders`} in Trail Finder${g.n > 1 ? ` (${byText(g)})` : ""}.${mapped || ""}` };
  }

  // ---------- counts for the whole map ----------
  // Plain REST read (no sign-in library needed), a page of 1000 rows at a time.
  async function loadCounts() {
    const acct = window.tfAccount;
    if (!acct || !acct.enabled || !navigator.onLine) return;
    const next = new Map(), n = ins;
    try {
      for (let from = 0; from < 50000; from += 1000) {
        const r = await fetch(`${acct.url}/rest/v1/trail_grade_counts?select=osm_type,osm_id,grade,riders`, {
          headers: { apikey: acct.key, Authorization: `Bearer ${acct.key}`, Range: `${from}-${from + 999}` } });
        if (!r.ok) return;   // the table isn't set up yet, or no signal: keep what this device had
        const rows = await r.json();
        rows.forEach((x) => { const k = keyOf(x.osm_type, x.osm_id), c = next.get(k) || {}; c[x.grade] = x.riders; next.set(k, c); });
        if (rows.length < 1000) break;
      }
    } catch { return; }
    if (n !== ins) return loadCounts();   // a grade got in meanwhile: these may be the counts before it
    Object.values(queued()).forEach((v) => count(next, v.rows, v.from || null, v.grade));   // the ones still waiting count here too
    loads++;
    const before = JSON.stringify([...counts]), after = JSON.stringify([...next]);
    counts = next;
    lsSet(CACHE, Object.fromEntries(next));
    if (before !== after) changed();
  }

  // ---------- giving a grade ----------
  // Every grade waits on this device (tf:gradeQueue: trail key -> { rows, grade, at, from, blind }) until the server has it, so a
  // grade shows at the tap (alex 2026-12-31: the buttons went grey until the server answered) and none is lost when the
  // signal goes or the app is closed. from: the grade the counts had before; blind: tapped before the rider's own was known.
  let mem = null;   // the same list, only while this phone's storage takes nothing (full, or off)
  const queued = () => (mem ? JSON.parse(JSON.stringify(mem)) : lsGet(QKEY) || {});
  const putQueued = (q) => { lsSet(QKEY, Object.keys(q).length ? q : null); mem = JSON.stringify(lsGet(QKEY) || {}) === JSON.stringify(q) ? null : q; };
  const had = new Map(), landed = new Map(), busy = new Map(); let ins = 0, loads = 0;   // ins: how many got in, all trails; loads: times the counts were read; by trail key: the grade the server has, how many got in, being sent
  const SAVE_MS = 10000;
  async function save(rows, grade) {
    const acct = window.tfAccount, ctl = new AbortController(), until = (b) => (b.abortSignal ? b.abortSignal(ctl.signal) : b);
    let t = 0;
    const go = async () => {
      await acct.load();
      if (!acct.client || !acct.user) return acct.savedSession ? "network" : "Sign in first";   // signed in, but that couldn't load this time: kept
      if (ctl.signal.aborted) return "network";
      const ids = rows.map((r) => r.osm_id), type = rows[0].osm_type;
      const { error } = await until(grade
        ? acct.client.from("trail_grades").upsert(rows.map((r) => ({ ...r, grade, updated_at: new Date().toISOString() })), { onConflict: "user_id,osm_type,osm_id" })
        : acct.client.from("trail_grades").delete().eq("user_id", acct.user.id).eq("osm_type", type).in("osm_id", ids));
      return error ? error.message || "error" : null;
    };
    // A signal that stalls without dropping: given up after 10 s, and the grade stays on the phone for the next try.
    const late = new Promise((ok) => { t = setTimeout(() => { ctl.abort(); ok("network"); }, SAVE_MS); });
    try { return await Promise.race([go(), late]); } catch (x) { return (x && x.message) || String(x); } finally { clearTimeout(t); }
  }
  const offlineErr = (e) => !navigator.onLine || /fetch|network|load failed|abort/i.test(String(e));
  // The trail whose card is open says how it went, if it's this one.
  const tell = (k, msg, grade) => {
    const box = document.getElementById("riderGrade");
    if (!box || !box.getClientRects().length || !current || keyOf(current.osmType || "way", current.id) !== k) return false;
    if (grade !== undefined) mine = grade;
    paint(box, current, msg);
    return true;
  };
  // One trail's grades go up one at a time, the newest tap last. later: from flush (nobody just tapped).
  function send(k, later) {
    if (!busy.has(k)) busy.set(k, sendAll(k, later).finally(() => busy.delete(k)));
    return busy.get(k);
  }
  async function sendAll(k, later) {
    for (let v; (v = queued()[k]);) {
      const seen = loads, e = await save(v.rows, v.grade), q = queued(), now = q[k];
      if (!now) return null;
      const last = now.at === v.at;   // no newer tap meanwhile
      if (!e) {
        had.set(k, v.grade); landed.set(k, (landed.get(k) || 0) + 1); ins++;
        if (last) delete q[k]; else { now.from = v.grade; now.blind = false; }
        putQueued(q);
        if (v.blind || seen !== loads) loadCounts();   // read meanwhile: maybe with this one already in, so counted twice
        if (last) tell(k, v.grade ? "Thanks! Your grade is in." : "Your grade is taken back.");
        continue;
      }
      if (!last) continue;   // the newer tap is tried, and says how it went
      if (offlineErr(e) || (later && /busy/.test(e))) {
        busy.delete(k);
        tell(k, offlineErr(e) ? "No signal: saved on this phone, it goes up when you're back online." : "");
        if (navigator.onLine) { clearTimeout(again); again = setTimeout(flush, 60000); }
        return e;
      }
      delete q[k]; putQueued(q);
      countHere(v.rows, v.grade, v.from || null);
      const say = "Couldn't save your grade: " + (window.tfErrText ? window.tfErrText(e) : e) + ".", name = v.rows[0].trail_name;
      if (!tell(k, say, had.has(k) ? had.get(k) : v.from || null) && window.tfToast) window.tfToast(name ? `${name}: ${say}` : say);
    }
    return null;
  }
  let flushing = false, again = 0;
  async function flush() {
    if (flushing || !Object.keys(queued()).length || !navigator.onLine || !window.tfAccount) return;
    flushing = true;
    try {
      await window.tfAccount.load();
      if (!window.tfAccount.client || !window.tfAccount.user) return;
      for (const k of Object.keys(queued())) { const e = await send(k, true); if (e && offlineErr(e)) break; }
    } finally { flushing = false; }
    loadCounts();
  }
  // Count the change on this device right away, so the trail shows it before the next load.
  function count(counts, rows, was, now) {
    rows.forEach((r) => {
      const k = keyOf(r.osm_type, r.osm_id), c = { ...(counts.get(k) || {}) };
      if (was && c[was]) c[was]--;
      if (now) c[now] = (c[now] || 0) + 1;
      LEVELS.forEach((l) => { if (!c[l]) delete c[l]; });
      if (Object.keys(c).length) counts.set(k, c); else counts.delete(k);
    });
  }
  function countHere(rows, was, now) {
    count(counts, rows, was, now);
    lsSet(CACHE, Object.fromEntries(counts));
    changed();
  }

  // ---------- trail details section ----------
  const css = document.createElement("style");
  css.textContent = `
.rg-box { margin: 4px 0 10px; padding: 9px 11px; border: 1px solid var(--line); border-radius: 10px; }
.rg-box .rg-say { margin: 0 0 6px; }
.rg-box .rg-say .diff { margin-left: 2px; }
.rg-pick { display: flex; flex-wrap: wrap; gap: 6px; margin: 4px 0 2px; }
.rg-pick button { font: inherit; font-weight: 600; min-height: 38px; padding: 5px 10px; border-radius: 999px; border: 1px solid var(--line); background: var(--chip); color: var(--fg); cursor: pointer; }
.rg-pick button .rg-sym { margin-right: 3px; }
.rg-pick button.g-green .rg-sym { color: #2f9e44; } .rg-pick button.g-blue .rg-sym { color: #1c6fe0; } .rg-pick button.g-dbl .rg-sym { color: #d6202a; } .rg-pick button.g-pro .rg-sym { color: #e8590c; }
.rg-pick button[aria-pressed="true"] { background: var(--accent); color: var(--accent-fg, #fff); border-color: transparent; }
.rg-pick button[aria-pressed="true"] .rg-sym { color: inherit; }
.rg-pick button:disabled { opacity: .6; cursor: default; }
.rg-msg { font-size: .88rem; }`;
  document.head.appendChild(css);

  let current = null, mine = null;   // the trail whose details are open, and this rider's grade for it
  const rowsOf = (t) => {
    const type = t.osmType || "way", name = t.tags && (t.tags.name || t.tags["mtb:name"] || t.tfName);
    const ids = [...new Set([t.id, ...(type === "way" && t.segIds ? t.segIds : [])])].slice(0, MAX_SEGS);
    return ids.map((id) => ({ osm_type: type, osm_id: id, trail_name: name ? String(name).slice(0, 120) : null }));
  };
  function paint(box, t, msg) {
    const g = of(t.id, t.osmType), acct = window.tfAccount;
    const me = acct && acct.user, wk = keyOf(t.osmType || "way", t.id), waiting = queued()[wk] && !busy.has(wk);
    const say = g ? `<strong>Riders say</strong> <span class="diff d-${g.d}">${SYM[g.d]} ${LABEL[g.d]}</span> <span class="muted">${g.n === 1 ? "1 rider" : `${g.n} riders`}${g.n > 1 ? `: ${esc(byText(g))}` : ""}</span>`
      : `<strong>No rider grades yet.</strong> <span class="muted">Ridden it? Say how hard it is.</span>`;
    const pick = me || (acct && acct.savedSession && !navigator.onLine)
      ? `<div class="muted">${mine ? "Your grade (tap it again to take it back):" : "Your grade, one tap:"}</div>
         <div class="rg-pick" role="group" aria-label="Your grade">${LEVELS.map((l) => `<button type="button" class="g-${l}" data-g="${l}" aria-pressed="${mine === l}"><span class="rg-sym" aria-hidden="true">${SYM[l]}</span>${LABEL[l]}</button>`).join("")}</div>`
      : acct && acct.enabled ? `<p><button type="button" class="linkish rg-signin">Sign in to give your grade</button> <span class="muted">(seeing grades needs no account)</span></p>` : "";
    // ⚑ Report on the riders' grades (moderation.js): 3 reports take this trail's rider grades out until alex checks them.
    const flag = g && window.tfMod ? ` ${window.tfMod.buttons("grade", t.id, "", t.osmType || "way")}` : "";
    box.innerHTML = `<p class="rg-say">${say}${flag}</p>${pick}<span class="muted rg-msg" role="status">${esc(msg || (waiting ? "Your grade is waiting for signal to go up." : ""))}</span>`;
    const signIn = box.querySelector(".rg-signin");
    if (signIn) signIn.addEventListener("click", () => { if (acct.open) acct.open(); else { const b = document.querySelector(".acct-btn"); if (b) b.click(); } });
    box.querySelectorAll(".rg-pick button").forEach((b) => b.addEventListener("click", () => give(box, t, b.dataset.g === mine ? null : b.dataset.g)));
  }
  function give(box, t, grade) {
    const rows = rowsOf(t), k = keyOf(rows[0].osm_type, t.id), was = mine, q = queued(), old = q[k];
    q[k] = { rows, grade, at: Date.now() + Math.random(), from: old ? old.from || null : was, blind: old ? !!old.blind : !had.has(k) };
    putQueued(q);
    mine = grade; countHere(rows, was, grade);
    if (!navigator.onLine) { paint(box, t, "No signal: saved on this phone, it goes up when you're back online."); return; }
    send(k);
    paint(box, t);
  }
  async function show(t) {
    current = t; mine = null;
    const box = document.getElementById("riderGrade"), k = keyOf(t.osmType || "way", t.id), w = queued()[k];
    if (!box) return;
    mine = w ? w.grade : had.get(k) || null;   // w: given here, not in yet, newer than the server's
    paint(box, t);
    const acct = window.tfAccount;
    if (!acct || !acct.enabled || !acct.user || !navigator.onLine) return;
    await acct.load();
    if (!acct.client || current !== t) return;
    const n = landed.get(k) || 0;
    const { data, error } = await acct.client.from("trail_grades").select("grade").eq("user_id", acct.user.id)
      .eq("osm_type", t.osmType || "way").eq("osm_id", t.id).maybeSingle();
    if (error || n !== (landed.get(k) || 0)) return;   // one got in meanwhile: this answer may be the one before it
    had.set(k, data ? data.grade : null);
    if (current !== t || !document.body.contains(box) || queued()[k]) return;
    mine = had.get(k);
    paint(box, t);
  }

  window.tfGrades = { of, rating, show, label: (d) => LABEL[d] };
  let who = null;
  window.addEventListener("tf:account", () => {
    const u = window.tfAccount && window.tfAccount.user, id = u ? u.id : null;
    if (id !== who) { who = id; had.clear(); }   // another rider: not the last one's grades
    flush();
    if (current && document.getElementById("riderGrade")) show(current);
  });
  window.addEventListener("online", () => { flush(); loadCounts(); });
  window.addEventListener("tf:grades", () => { const box = document.getElementById("riderGrade"); if (current && box && !box.querySelector(".rg-msg:not(:empty)")) paint(box, current); });
  if (counts.size) setTimeout(changed, 0);   // this device's copy from the last visit, until the fresh counts load
  setTimeout(() => { loadCounts(); flush(); }, 2500);
  setInterval(() => { if (document.visibilityState === "visible") loadCounts(); }, 10 * 60000);
})();
