// Ask in plain words (alex approved from the competitor review, 2026-10-27): one box on every sport's Find page, like
// "2-hour loop with prime loam near Squamish tomorrow". The free AI (Gemini, in the photo function, mode "ask": its own
// daily limits per app and per person) only reads the words and says what to look for: the place, the day, the length,
// the levels, prime loam, new... The answer always comes from the app's own data, the same as the rest of the app:
//  - MTB: loops (loops.js: from a parking lot, never bike park trails), trails (the All trails lists, the shared Loam
//    readings for that day, new trails, your Ridden list) or riding areas (data/riding-areas.json).
//  - Skiing: tours, nordic, snowshoe or snowmobile routes with their risk light, huts, the avalanche forecast (winter.js).
//  - Hunting: the spot card at the place (zone, what's open, rules: hunting.js).
//  - Fishing: stocked waters near the place, for the fish named (fishing.js), or the spot card.
//  - Adventure moto: ADV routes near the place (data/moto-routes.json), or the spot card. A trip ("3-day dirt trip from
//    Kamloops") also offers to start a Moto trip there (moto-trip.js), for those days, to add the routes to.
// When the AI isn't there (no signal to it, its daily limit reached, the function not updated yet) the words are read
// here, more simply, and the answer says so.
(() => {
  "use strict";
  const map = window.tfLeaflet;
  if (!map || !window.L || window.tfAsk) return;
  const AI_FN = "smooth-worker";
  // For alex's usage page (usage.js): what is asked or searched, and how many answers came back.
  const logUse = (...a) => (window.tfUse ? window.tfUse(...a) : (window.tfUseQ = window.tfUseQ || []).push(a));
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const kmTo = (a, b) => Math.hypot((a[1] - b[1]) * 111.32 * Math.cos(a[0] * Math.PI / 180), (a[0] - b[0]) * 110.57);
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const sportOf = () => ["ski", "hunt", "fish", "moto", "hike"].find((s) => document.body.classList.contains("sport-" + s)) || "mtb";
  const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const addDays = (iso, n) => { const d = new Date(iso + "T12:00"); d.setDate(d.getDate() + n); return localDay(d); };
  const dayName = (d) => {
    const n = Math.round((Date.parse(d + "T12:00") - Date.parse(localDay() + "T12:00")) / 864e5);
    return n <= 0 ? "today" : n === 1 ? "tomorrow" : new Date(d + "T12:00").toLocaleDateString(undefined, { weekday: "long" });
  };
  const fmtKm = (k) => (window.tfUnits && window.tfUnits.imp() ? (k < 1.609 ? window.tfUnits.under1() : window.tfUnits.km(k)) : (k < 1 ? "under 1 km" : `${k < 10 ? k.toFixed(1) : Math.round(k)} km`));

  // Each sport's own words (alex, 2026-10-26: "every mode should have its own feature").
  const SP = {
    mtb: { ph: "2-hour loop in prime loam near Squamish tomorrow", ex: ["2-hour loop in prime loam near Squamish tomorrow", "New blue trails near Pemberton I haven't ridden", "Where to ride today near me"] },
    ski: { ph: "Simple ski tour near Whistler", ex: ["Simple ski tour near Whistler", "Huts near Rogers Pass", "Avalanche danger near Revelstoke tomorrow"] },
    hunt: { ph: "What can I hunt near Pemberton", ex: ["What can I hunt near Pemberton", "Elk near Canmore", "Deer season near Kamloops"] },
    fish: { ph: "Lakes stocked with rainbow trout near Kamloops", ex: ["Lakes stocked with rainbow trout near Kamloops", "Where to fish near Squamish", "Fishing rules near Banff"] },
    hike: { ph: "Easy 2-hour hike to a waterfall near Squamish", ex: ["Easy 2-hour hike to a waterfall near Squamish", "Hike to a lake near Whistler", "Moderate hike with a view near Canmore"] },
    moto: { ph: "Forest road on an alpine ridge with an epic view", ex: ["Forest road on an alpine ridge with an epic view", "4 hour ride to a pass with glacier views near Pemberton", "Dirt route under 300 km near Kamloops", "3-day dirt trip from Kamloops", "Gas and camping near Lillooet"] },
  };

  const css = document.createElement("style");
  css.textContent = `
form.ask-box { display: flex; flex-direction: column; gap: 5px; margin: 0; }
form.ask-box label { font-size: .78rem; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; color: var(--muted); }
.ask-row { display: flex; gap: 6px; }
.ask-in { flex: 1; min-width: 0; font: inherit; font-size: 16px; box-sizing: border-box; padding: 9px 12px; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); color: var(--fg); }
.ask-go { font: inherit; font-size: .9rem; font-weight: 700; padding: 0 16px; min-height: 42px; border-radius: 12px; border: 0; background: #1f5fe0; color: #fff; cursor: pointer; }
.hub form.ask-box { margin: 10px 0 2px; }
#panel > .panel-head form.ask-box.ask-desk { margin: 2px 0 8px; }
dialog.ask-dlg form.ask-box label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
/* ONE bar for searching and asking, on phones and computers (alex 2026-11-07: "Not clear if I Ask things in the search
   bar or not? Should it be in the same bar or two separate bar?"). The sport's own search box takes questions (asks()
   below), says so in its placeholder, and its Go button turns into Ask while the words read like a question. The Ask box
   is only used inside the answer sheet now. */
form.ask-box:not(.ask-in-dlg) { display: none !important; }
.ask-will { all: unset; box-sizing: border-box; display: block; width: 100%; cursor: pointer; margin: 2px 0 0; padding: 9px 12px; border-radius: 12px; border: 1px dashed #1f5fe0; font-size: .9rem; font-weight: 600; color: #1f5fe0; line-height: 1.3; }
.ask-will b { font-weight: 700; }
#trailHits .hnote .ask-will { margin: 0; }
.ask-will[hidden] { display: none; }
#skFindForm.tf-asking ~ #skPlaceMsg, form.ps-box.tf-asking .ps-msg { display: none; }
.ask-try { all: unset; display: none; box-sizing: border-box; cursor: pointer; font-size: .84rem; color: var(--muted); padding: 2px 2px 4px; line-height: 1.35; }
.ask-try b { color: #1f5fe0; font-weight: 600; }
dialog.ask-dlg { border: 1px solid var(--line); border-radius: 14px; background: var(--panel); color: var(--fg); padding: 14px; width: min(540px, calc(100vw - 16px)); max-height: calc(100dvh - 24px); overflow: auto; box-sizing: border-box; box-shadow: 0 10px 40px rgba(0,0,0,.3); font: inherit; }
dialog.ask-dlg::backdrop { background: rgba(0,0,0,.45); }
dialog.ask-dlg h2 { margin: 0 0 8px; font-family: var(--font-display); font-size: 1.25rem; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
dialog.ask-dlg h2 button { font: inherit; border: 0; background: none; color: var(--muted); font-size: 1.3rem; cursor: pointer; min-width: 40px; min-height: 40px; }
dialog.ask-dlg h3 { margin: 14px 0 6px; font-size: .76rem; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
.ask-said { margin: 10px 0 0; font-size: .92rem; font-weight: 650; }
.ask-chips { display: flex; flex-wrap: wrap; gap: 4px; margin: 6px 0 0; padding: 0; list-style: none; }
.ask-chips li { font-size: .76rem; padding: 2px 9px; border-radius: 999px; background: var(--chip, #eef1f4); border: 1px solid var(--line); }
.ask-note { margin: 6px 0 0; color: var(--muted); font-size: .8rem; }
.ask-warn { color: #b45309; }
.ask-care { margin: 12px 0 0; padding: 12px 14px; border: 1px solid var(--line); border-left: 4px solid #1f5fe0; border-radius: 12px; font-size: .95rem; line-height: 1.45; }
.ask-care p { margin: 8px 0 0; }
.ask-care p a { color: var(--accent, #1f6f4a); }
.ask-care-go { display: flex; gap: 8px; margin: 12px 0 4px; }
.ask-care-go a { flex: 1; display: flex; align-items: center; justify-content: center; min-height: 48px; border-radius: 12px; background: #1f5fe0; color: #fff; font-weight: 700; text-decoration: none; }
.ask-care-any { font: inherit; font-size: .9rem; margin: 10px 0 0; min-height: 44px; padding: 0 14px; border: 1px solid var(--line); border-radius: 12px; background: none; color: var(--muted); cursor: pointer; }
.ask-off .ask-ai-on { display: block; width: 100%; margin: 8px 0 2px; min-height: 44px; font: inherit; font-size: .9rem; font-weight: 700; border-radius: 10px; border: 1px solid #1f5fe0; background: none; color: #1f5fe0; cursor: pointer; }
.ask-ex { display: flex; flex-direction: column; gap: 5px; margin: 6px 0 0; }
.ask-ex button { all: unset; box-sizing: border-box; cursor: pointer; font-size: .86rem; padding: 8px 10px; border-radius: 10px; border: 1px dashed var(--line); color: #1f5fe0; }
ol.ask-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
ol.ask-list > li > button { width: 100%; text-align: left; font: inherit; padding: 9px 11px; border-radius: 10px; border: 1px solid var(--line); background: var(--chip, #fff); color: var(--fg); cursor: pointer; display: flex; flex-direction: column; gap: 2px; min-height: 44px; }
ul.ask-seasons { list-style: none; margin: 0 0 8px; padding: 0; display: flex; flex-direction: column; gap: 8px; }
ul.ask-seasons small { display: block; color: var(--muted); font-size: .8rem; }
ol.ask-list b { font-size: .96rem; } ol.ask-list small { color: var(--muted); font-size: .8rem; }
.ask-dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 5px; }
.ask-new { display: inline-block; font-size: .7rem; font-weight: 800; padding: 1px 7px; border-radius: 999px; background: #b8f03a; color: #10230f; margin-left: 6px; vertical-align: 1px; }
.ask-lv { font-weight: 800; margin-right: 4px; }
.ask-areas { display: flex; flex-wrap: wrap; gap: 5px; margin: 0 0 4px; }
.ask-areas button { font: inherit; font-size: .82rem; font-weight: 600; padding: 6px 11px; min-height: 36px; border-radius: 999px; border: 1px solid var(--line); background: var(--chip, #fff); color: var(--fg); cursor: pointer; }
.ask-areas button[aria-pressed="true"] { background: #1f5fe0; border-color: #1f5fe0; color: #fff; }
.ask-act { font: inherit; font-weight: 700; padding: 10px 14px; min-height: 44px; border-radius: 12px; border: 0; background: #1f5fe0; color: #fff; cursor: pointer; width: 100%; margin: 6px 0 0; }
.ask-act.ask-act2 { background: transparent; color: #1f5fe0; box-shadow: inset 0 0 0 2px #1f5fe0; }
.ask-more { font: inherit; font-weight: 700; padding: 8px 14px; min-height: 44px; border-radius: 12px; border: 1px solid var(--line); background: var(--chip, #fff); color: #1f5fe0; cursor: pointer; width: 100%; margin: 6px 0 0; }
.ask-wait { color: var(--muted); font-size: .88rem; padding: 6px 0; }
ol.ask-plan { margin: 0; padding: 0 0 0 4px; list-style: none; counter-reset: st; display: flex; flex-direction: column; gap: 6px; }
ol.ask-plan li { counter-increment: st; display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px; font-size: .95rem; padding: 8px 10px 8px 34px; border: 1px solid var(--line); border-radius: 10px; position: relative; }
ol.ask-plan li::before { content: counter(st); position: absolute; left: 9px; top: 8px; width: 18px; height: 18px; border-radius: 50%; background: #c94c08; color: #fff; font-size: .72rem; font-weight: 800; display: grid; place-items: center; }
ul.ask-why { margin: 4px 0 0; padding: 0 0 0 18px; font-size: .84rem; display: flex; flex-direction: column; gap: 3px; }
ol.ask-plan small { color: var(--muted); font-size: .78rem; flex-basis: 100%; }`;
  document.head.append(css);

  // ---------- the box (on each sport's Find page) and the answer sheet ----------
  const boxHtml = (sp, cls = "") => `<form class="ask-box ${cls}" data-ask="${sp}" role="search"><label for="askIn-${sp}${cls ? "-" + cls : ""}">💬 Ask in plain words</label>
    <div class="ask-row"><input class="ask-in" id="askIn-${sp}${cls ? "-" + cls : ""}" type="search" enterkeyhint="search" autocomplete="off" placeholder="${esc(SP[sp].ph)}" aria-label="Ask in plain words"><button type="submit" class="ask-go">Ask</button></div></form>`;
  document.addEventListener("click", (e) => { const b = e.target.closest && e.target.closest(".ask-try"); if (b) open(b.dataset.try); });
  // The sport's own search box answers questions too (interface review 2026-11-02: two search boxes on Find). Words that
  // read like a question ("loop near Squamish tomorrow", "what can I hunt near Pemberton") go to Ask; names (a trail, a
  // town, "Lord of the Squirrels") stay with the normal search.
  // alex 2026-11-06: "Simple ski tour in the duffeys" got "No place named …" ("Not clear where to ask"): "in the …",
  // planning words and how hard read as a question too, and words that aren't a place go to Ask. One box for everything.
  const QWORD = /\b(near|nearby|around|loop|loops|where|what|which|how|when|best|today|tomorrow|tonight|weekend|stocked|danger|hours?|km|under|i|me)\b/i;
  // (not in MTB, where trail names like "Walk in the Park" are searched by name)
  const QMORE = /\b(in the|plan|touring|simple|easy|beginner|intermediate|advanced|challenging|want|find|show)\b/i;
  // Hiking: a hike's own name ("Lost Lake Loop") stays with the search, and "loop" alone doesn't make a question there.
  const HQ = /\b(near|nearby|around|where|what|which|how|when|best|today|tomorrow|weekend|hours?|km|under|i|me|hike|hikes|hiking|walk|waterfall|lake|view)\b/i;
  const hikeName = (q) => !!(window.tfHike && window.tfHike.named && window.tfHike.named(q));
  // Adventure moto: words that describe a ride ("alpine ridge road with views") always go to Ask (moto-find.js).
  const rideDesc = (q) => (sportOf() === "moto" && window.tfMotoFind ? window.tfMotoFind.read(q) : null);
  // Words that say someone may be thinking about suicide or hurting themselves (alex's reel of 2026-12-30: "no answer
  // when a user talks about self-harm"). They get the 9-8-8 card, not a trail search: nothing goes to Google's AI and
  // nothing is written on the usage page (usage.js asks tfCare too). A trail's name ("Suicide Hill", "Killing Me Softly") and
  // "without killing myself" don't count, and "Search for it anyway" is always there. Test: scripts/ask-care-test.mjs.
  const CARE = [
    /\b(kill|killing|hang|hanging|shoot|shooting) myself\b(?! an? )/, /\b(end|ending|take|taking) (my|my own) life\b(?! (jacket|vest|in my))/, /\bend it all\b/,
    /\b(want|wanna|wish|going|ready) (to )?(die|be dead|disappear forever)\b/, /\bwish i (was|were) (dead|never born)\b/, /\bbetter off (dead|without me)\b/,
    /\b(don t|dont|do not) (want|wanna) (to )?(live|be alive|wake up|exist)\b/, /\bno (reason|point) (to live|living|in living)\b/,
    /\b(want|going|gonna|need|urge|thinking of|thinking about|feel like) (to )?(hurt|harm|cut|hurting|harming|cutting) myself\b/,
    /\bself harm(ing)?\b/, /\bcommit(ting)? suicide\b/, /\bsuicidal thoughts?\b/, /\b(i m|im|i am|feel|feeling) (so |very |really )?suicidal\b/, /\bthinking (of|about) suicide\b/,
    /\bme (suicider|tuer|pendre)\b/, /\bm (enlever|oter) la vie\b/, /\bmettre fin a (mes jours|ma vie)\b/, /\bfinir (avec )?(ma vie|mes jours)\b/, /\ben finir avec (la|ma) vie\b/, /\b(envie|veux|voudrais) (d |de )?(en finir|mourir|disparaitre pour toujours)\b/,
    /\bveux plus vivre\b/, /\b(plus|aucune) (envie|raison) de vivre\b/, /\b(envie|besoin|veux|vais) (de )?me (faire du mal|blesser|couper)\b/, /\b(idees|pensees) suicidaires\b/, /\b(suis|sens) suicidaire\b/, /\bpense(r|s)? au suicide\b/,
  ];
  // Turned around ("without killing myself") only counts as a search when the rest is about riding: a card shown for
  // nothing costs one tap, a missed one may cost a lot more.
  const NOT_CARE = /\b(without|avoid|won t|wont|not to|don t|dont|do not|(don t|dont|do not|not) want to|not going to|i m not|im not|sans|pas|eviter de)$/;
  const RIDE = /\b(trails?|rid(e|ing)|loops?|routes?|roads?|descents?|climbs?|hik(e|es|ing)|ski(ing)?|bik(e|ing)|runs?|lakes?|black|blue|green|easy|beginner|sentiers?|pistes?|descentes?|boucles?|randonnees?|velo|chemins?|lacs?|faciles?)\b/;
  const care = (q) => {
    const t = norm(q), out = RIDE.test(t);
    return CARE.some((r) => { const m = r.exec(t); return !!m && !(out && NOT_CARE.test(t.slice(0, m.index).trim())); });
  };
  window.tfCare = care;
  const asks = (q) => care(q) ? true : q.trim().split(/\s+/).length >= 3 && rideDesc(q) ? true : sportOf() === "hike" ? q.trim().split(/\s+/).length >= 3 && !hikeName(q) && (HQ.test(q) || QMORE.test(q)) : !!SP[sportOf()] && q.trim().split(/\s+/).length >= 3 && (QWORD.test(q) || (sportOf() !== "mtb" && QMORE.test(q)) || (sportOf() === "ski" && planLike(q)) || (sportOf() === "moto" && motoRide(q)));
  // (Skiing: a plan of the day typed without "I want…", like "start at the top of Showcase, ski DOA, finish in Lakeside
  // Bowl", goes to Ask too, which makes it a tour; the video thread found it running a place search, 2026-11-05.)
  document.addEventListener("submit", (e) => {
    // Only each sport's own search under its buttons (and Skiing's find box), not a box like Plan a route's "Add a place".
    const f = e.target.closest && e.target.closest("form.ps-box, form#skFindForm");
    const inp = f && f.querySelector("input"), q = inp ? inp.value.trim() : "";
    const own = f && (f.id === "skFindForm" || (f.previousElementSibling && f.previousElementSibling.matches(".hn-actions, .fs-actions, .mt-actions, .hk-actions")));
    if (!own || f.closest("dialog") || !asks(q)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    inp.blur(); open(q);
  }, true);
  // While typing in that one bar: when the words read like a question, Go says Ask and one line says what will happen.
  const ownBox = (el) => {
    if (!el || el.tagName !== "INPUT") return null;
    if (el.id === "trailQ") return { inp: el, btn: $("trailGo"), row: null };   // its list under the box says it (index.html)
    const f = el.closest("form.ps-box, form#skFindForm");
    if (!f || f.closest("dialog")) return null;
    const own = f.id === "skFindForm" || (f.previousElementSibling && f.previousElementSibling.matches(".hn-actions, .fs-actions, .mt-actions, .hk-actions"));
    return own ? { inp: el, btn: f.querySelector(".ps-go"), row: f.querySelector(".ps-row") } : null;
  };
  const askCue = (b) => {
    if (!b) return;
    const on = asks(b.inp.value || "");
    if (b.btn) {
      if (!b.btn.dataset.word) b.btn.dataset.word = b.btn.textContent;
      b.btn.textContent = on ? "Ask" : b.btn.dataset.word;
    }
    if (!b.row) return;
    // (inside the form, right under its row, so it stays with the box wherever the pane puts it)
    let will = b.row.nextElementSibling && b.row.nextElementSibling.classList.contains("ask-will") ? b.row.nextElementSibling : null;
    if (!will && !on) return;
    if (!will) { will = document.createElement("button"); will.type = "submit"; will.className = "ask-will"; b.row.after(will); }
    will.hidden = !on;
    will.innerHTML = on ? `<span aria-hidden="true">💬 </span><span>Ask</span> <b>“${esc(b.inp.value.trim())}”</b>` : "";
    b.row.closest("form").classList.toggle("tf-asking", on);
  };
  // The Ask button under the search box asks whatever was typed, question words or not (the box offers it when 3 words
  // or more matched nothing: "is Lord of the Squirrels open", Fable MTB review 2026-12-04).
  document.addEventListener("click", (e) => { if (e.target.closest && e.target.closest("[data-ask-now]")) trailAsk(e, true); }, true);
  document.addEventListener("input", (e) => askCue(ownBox(e.target)));
  document.addEventListener("search", (e) => askCue(ownBox(e.target)), true);   // the ✕ in the box
  document.addEventListener("focusout", (e) => { const b = ownBox(e.target); if (b) setTimeout(() => askCue(b), 0); });
  const trailAsk = (e, any) => {
    const inp = $("trailQ"), q = inp ? inp.value.trim() : "";
    if (!(any ? q : asks(q))) return;
    e.preventDefault(); e.stopImmediatePropagation();
    inp.blur(); open(q);
  };
  document.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target && e.target.id === "trailQ") trailAsk(e); }, true);
  document.addEventListener("click", (e) => { if (e.target.closest && e.target.closest("#trailGo")) trailAsk(e); }, true);
  document.addEventListener("submit", (e) => {
    const f = e.target.closest && e.target.closest("form[data-ask]");
    if (!f) return;
    e.preventDefault();
    const inp = f.querySelector(".ask-in"), q = inp.value.trim();
    inp.blur();
    open(q);
  });
  // MTB on a computer: above Where to ride today (on phones it's on the Find page, index.html's hubHtml).
  const desk = () => {
    if (document.querySelector("form.ask-desk")) return;
    const a = $("todayBtn") || $("wantList");
    if (a) a.insertAdjacentHTML("beforebegin", boxHtml("mtb", "ask-desk"));
  };
  // The other sports: in their own panel, under their buttons. Adventure moto's panel comes when Moto is first picked.
  const PANES = { ski: ["#skiPane", "#skPlaces"], hunt: ["#huntPane", ".ps-box"], fish: ["#fishPane", ".ps-box"], moto: ["#motoPane", ".ps-box"] };
  function mount() {
    desk();
    let left = 0;
    for (const [sp, [pane, after]] of Object.entries(PANES)) {
      const p = document.querySelector(pane);
      if (!p) { left++; continue; }
      if (p.querySelector("form.ask-box")) continue;
      const a = p.querySelector(after);
      if (a) a.insertAdjacentHTML("afterend", boxHtml(sp)); else p.insertAdjacentHTML("afterbegin", boxHtml(sp));
    }
    return left;
  }
  if (mount()) {
    const mo = new MutationObserver(() => { if (!mount()) mo.disconnect(); });
    mo.observe(document.body, { childList: true, subtree: true });
  }

  const dlg = document.createElement("dialog");
  dlg.className = "ask-dlg";
  dlg.tabIndex = -1;   // the sheet itself takes the focus, not the ✕ (and the phone's keyboard stays down)
  dlg.innerHTML = `<h2><span>💬 Ask</span><button type="button" aria-label="Close">✕</button></h2><div class="ask-top"></div><div class="ask-head"></div><div class="ask-out"></div>`;
  document.body.append(dlg);
  dlg.querySelector("h2 button").addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });   // a tap outside the sheet
  dlg.querySelector(".ask-out").addEventListener("click", (e) => { if (e.target.closest("button") && !e.target.closest(".ask-ex, .ask-more")) logUse("pick", "Ask"); });
  const close = () => { if (dlg.open) dlg.close(); };
  // Opened from Skiing's Plan a tour ("Tap the map where you start", alex 2026-11-07: "When I click plan a route I want
  // to be able to ask what I want to plan"): the words are read as the plan of the day, whatever they're worded like.
  let planAsk = false;
  dlg.addEventListener("close", () => { planAsk = false; });
  const PLAN_EX = ["Start at the top of Showcase, ski DOA, finish in Lakeside Bowl", "Start at Joffre Lakes parking, skin up the Shoulder, finish at the parking", "From the top of 7th Heaven ski Lakeside Bowl and finish at the bottom of 7th Heaven"];

  // Why the AI didn't read the question. Off by choice (More, Google's AI): a button turns it back on from here, since
  // a No tapped by accident was easy to miss (alex, 2026-11-10); "ask again later" only when the AI itself failed.
  const aiNote = (ai) => ai.ok ? "" : ai.off
    ? `<p class="ask-note ask-off"><span>${esc(ai.why)}</span> <button type="button" class="ask-ai-on" data-ai-on>Turn Google's AI back on</button></p>`
    : `<p class="ask-note">${esc(ai.why)} Read here more simply: ask again later for a smarter read.</p>`;
  // The button asks again (18 or older box, welcome.js). Once the AI is on, from here or from More, the off note goes
  // at once (alex: not shown when it's on) and an open Ask reads its question again with the AI.
  dlg.addEventListener("click", (e) => { if (e.target.closest("[data-ai-on]") && window.tfAiConsent) window.tfAiConsent.set(true); });
  document.addEventListener("tf:aiconsent", (ev) => {
    if (!ev.detail || !ev.detail.ok) return;
    const had = dlg.querySelector(".ask-off");
    document.querySelectorAll(".ask-off").forEach((n) => n.remove());
    const q = dlg.querySelector(".ask-in") && dlg.querySelector(".ask-in").value.trim();
    if (had && dlg.open && q) open(q);
  });
  let token = 0;
  // A finger in Adventure moto's search box: what an answer needs starts loading while the words are typed.
  document.addEventListener("focusin", (e) => { if (e.target.matches && e.target.matches(".ask-in") && sportOf() === "moto") warmMoto(); });
  function warmMoto() { const F = window.tfMotoFind; if (F && F.warm) F.warm(); motoRoutes(); }
  // The 9-8-8 card (care() above). The facts are 988.ca's own: call or text, day and night, in English or French, free.
  // tel: and sms: open the phone's own apps; nothing is sent by us.
  function careCard(q, o, head, out) {
    head.innerHTML = `<div class="ask-care" role="alert"><b>Are you thinking about suicide, or worried about someone?</b>
      <p>You can talk to a person now. The Suicide Crisis Helpline (9-8-8) answers calls and texts across Canada, day and night, in English and French, for free.</p>
      <div class="ask-care-go"><a href="tel:988">Call 9-8-8</a><a href="sms:988">Text 9-8-8</a></div>
      <p>If someone's life is in danger, call <a href="tel:911">9-1-1</a>.</p>
      <p class="ask-note">Source: <a href="https://988.ca" target="_blank" rel="noopener">988.ca</a>. Outside Canada: <a href="https://findahelpline.com" target="_blank" rel="noopener">findahelpline.com</a>.</p></div>`;
    out.innerHTML = `<button type="button" class="ask-care-any">Search for it anyway</button>`;
    out.querySelector("button").addEventListener("click", (e) => { e.stopPropagation(); open(q, { ...(o || {}), any: true }); });   // (never counted as a pick)
  }
  async function open(q, o) {
    const sp = sportOf(), my = ++token;
    if (sp === "moto") warmMoto();
    if (o && !o.any) planAsk = !!o.plan && (sp === "ski" || sp === "moto");
    dlg.querySelector(".ask-top").innerHTML = boxHtml(sp, "ask-in-dlg");
    const inp = dlg.querySelector(".ask-in");
    inp.value = q || "";
    if (!dlg.open) { try { dlg.showModal(); } catch { dlg.setAttribute("open", ""); } dlg.focus(); }
    const head = dlg.querySelector(".ask-head"), out = dlg.querySelector(".ask-out");
    if (!q) {
      head.innerHTML = "";
      out.innerHTML = planAsk && sp === "moto" ? `<p class="ask-note">Type the ride you want: where you start, places on the way, where you finish or a loop, how long, and dirt or paved. For example:</p><div class="ask-ex">${MOTO_PLAN_EX.map((x) => `<button type="button">${esc(x)}</button>`).join("")}</div>`
        : planAsk ? `<p class="ask-note">Type your plan of the day: where you start, the lines you want to ski or climb, and where you finish. For example:</p><div class="ask-ex">${PLAN_EX.map((x) => `<button type="button">${esc(x)}</button>`).join("")}</div>`
        : `<p class="ask-note">Type what you're after, the way you'd ask a friend. For example:</p><div class="ask-ex">${SP[sp].ex.map((x) => `<button type="button">${esc(x)}</button>`).join("")}</div>`;
      out.querySelectorAll(".ask-ex button").forEach((b) => b.addEventListener("click", () => open(b.textContent)));
      setTimeout(() => inp.focus(), 50);
      return;
    }
    if (care(q) && !(o && o.any)) return careCard(q, o, head, out);
    head.innerHTML = `<p class="ask-wait">Reading your question…</p>`;
    out.innerHTML = "";
    // Every question goes on the usage page, also one replaced by a newer question or stopped partway (until
    // 2026-11-17 only finished answers were sent): its count of answers is then unknown (null).
    let sent = false;
    const sendUse = (n) => { if (!sent) { sent = true; logUse("search", "Ask:" + q, n); } };
    try { await answerOf(q, sp, my, head, out, sendUse); } finally { sendUse(null); }
  }
  // A ride described in plain words (alex 2026-12-22: "I want to ride some fsr on top of a ridge in the alpine or
  // subalpine with epic view"): moto-find.js reads it on the phone at once and finds roads like it. The AI is asked too
  // only when words are left that it doesn't know (and only if it was already said yes to), for 1.2 s at most. null = not a described ride: the usual answers.
  async function describedRide(q, my) {
    if (window.tfLoadMoto && !window.tfMotoFind) await window.tfLoadMoto().catch(() => {});
    const F = window.tfMotoFind;
    if (!F || motoNights(q)) return null;
    let d = F.read(q);
    if (d && !d.place && motoNamed(q, ((await motoRoutes()) || {}).routes || []).length) return null;   // an ADV route named in the words
    // Its places without the rest: "Squamish to Pemberton with a view", or "start in Hope, over the pass, finish in
    // Princeton", is a ride to plan. So is a loop from a place typed in Plan a route.
    if (d) {
      const m = motoSteps(d.clean), ns = [m.start, ...m.vias, m.end].filter((n) => n && !F.plain(n));
      if (d.ab || (m.start && m.end && ns.length > 1) || (planAsk && m.loop && ns.length)) return { ride: true, clean: d.clean };
    }
    if (d && d.left.length > 1 && (!window.tfAiConsent || window.tfAiConsent.ok())) {
      const ai = await Promise.race([aiParse(q, "moto"), new Promise((r) => setTimeout(() => r({ ok: false }), 1200))]);
      if (my !== token) return null;
      if (ai.ok) { d = F.merge(d, { ...ai, q }); d.ai = true; }
    }
    return d;
  }
  // Where to look: a region or a province riders name, the middle of two places, or a place on the map.
  async function rideWhere(F, d, p) {
    if (d.btw) {
      const [a, b] = await Promise.all(d.btw.map((t) => rideWhere(F, { place: t }, { ...p, place: t })));
      if (a && b && a.c && b.c) {
        const c = [(a.c[0] + b.c[0]) / 2, (a.c[1] + b.c[1]) / 2], half = map.distance(a.c, b.c) / 2000;
        if (half < 400) return { c, name: `${a.name} – ${b.name}`, region: true, R: Math.max(35, half + 20), in: null };
      }
      return a || b;
    }
    if (d.prov && d.place !== d.prov) { const a = F.placeOf && (await F.placeOf(d.place, d.prov)); if (a) return a; }   // "Thompson, Manitoba" isn't the river in BC
    return (F.regionOf && F.regionOf(d.place, d.prov && d.place === d.prov ? d.prov : "", d.dir)) || (d.place && F.placeOf && (await F.placeOf(d.place, d.prov))) || whereOf(p);
  }
  // true when it answered.
  async function rideAnswer(d, my, head, out, sendUse) {
    const F = window.tfMotoFind;
    const p = { ...blank("moto"), q: d.q, place: d.place, near_me: !d.place };
    head.innerHTML = `<p class="ask-said">Rides like you described</p>`;
    out.innerHTML = `<p class="ask-wait">Finding the place…</p>`;
    const at = await rideWhere(F, d, p);
    if (my !== token) return true;
    if (!at) { sendUse(0); out.innerHTML = `<p class="ask-note ask-warn">Couldn't find “${esc(d.place)}” on the map. Try the town's name, or move the map there and ask “near here”.</p>`; return true; }
    out.innerHTML = `<p class="ask-wait">Looking at the dirt roads around there…</p>`;
    const r = await F.find(d, at, () => my !== token);
    if (my !== token || !r) return true;
    if (r.err === "signal") { sendUse(0); out.innerHTML = `<p class="ask-note ask-warn">No signal: finding rides needs the internet the first time around a place.</p>`; return true; }
    if (r.err) return false;   // the road list isn't there: the usual answers
    if (!dlg.open || sportOf() !== "moto") { sendUse(r.n); return true; }   // closed, or another sport, while it looked
    sendUse(r.n); close(); F.show();
    return true;
  }
  async function answerOf(q, sp, my, head, out, sendUse) {
    if (sp === "moto") {
      const d = await describedRide(q, my);
      if (my !== token) return;
      if (d && d.ride) q = d.clean;
      else if (d && (await rideAnswer(d, my, head, out, sendUse))) return;
      if (my !== token) return;
    }
    const ai = await aiParse(q, sp);
    if (my !== token) return;
    // Said another way ("somewhere up there where you see for days"): the AI's own words for it are read as a ride too.
    if (sp === "moto" && ai.ok && window.tfMotoFind && !motoNights(q) && !motoRide(q) && ai.what !== "spot" && !motoNamed(q, ((await motoRoutes()) || {}).routes || []).length) {
      if (my !== token) return;
      const d = window.tfMotoFind.merge(null, { ...ai, q });
      if (d && !d.ab && (await rideAnswer(d, my, head, out, sendUse))) return;
      if (my !== token) return;
    }
    const p = ai.ok ? fromAi(ai, q, sp) : localParse(q, sp);
    if (planAsk) p.plan = true;
    // A ride typed in Adventure moto gets its own heading once it is worked out ("A ride from Squamish to Pemberton"):
    // until then a plain one, not "ADV routes near Pemberton" for a second (ADV review C6, 2026-12-08). The usual
    // heading comes back (p.headBack) when the words turn out not to be a ride.
    const ride = sp === "moto" && (p.plan || motoRide(q));
    let fullHead = "";
    const setHead = (h) => { fullHead = h; if (!ride) head.innerHTML = h; };
    if (ride) { head.innerHTML = `<p class="ask-said">Plan a route</p><ul class="ask-chips"></ul>${aiNote(ai)}`; p.headBack = () => { head.innerHTML = fullHead; }; }
    setHead(`<p class="ask-said">${esc(p.summary || summaryOf(p, sp))}</p><ul class="ask-chips">${chipsOf(p, sp).map((c) => `<li>${esc(c)}</li>`).join("")}</ul>
      ${aiNote(ai)}${ai.ok && window.tfFeedback && window.tfFeedback.aiReportBtn ? `<p class="ask-note">${window.tfFeedback.aiReportBtn("ask", (p.summary || "") + " [" + q + "]")}</p>` : ""}`);
    out.innerHTML = `<p class="ask-wait">Finding the place…</p>`;
    // A ski plan's own pieces ("finish in Lakeside Bowl") aren't the place to look around: they're found near the map.
    if (sp === "ski" && (planAsk || planLike(q)) && p.place && planSteps(q).some((x) => norm(x.name) === norm(p.place) || norm(p.place).includes(norm(x.name)))) p.place = "";
    const was = p.place;
    let at = await whereOf(p);
    if (my !== token) return;
    // A backcountry area read from the words ("in the duffys", "Duffy Lake"): the heading says where it looked.
    if (at && at.name && (at.region || p.place !== was)) {
      p.place = at.name; p.summary = "";
      setHead(`<p class="ask-said">${esc(summaryOf(p, sp))}</p><ul class="ask-chips">${chipsOf(p, sp).map((c) => `<li>${esc(c)}</li>`).join("")}</ul>${aiNote(ai)}`);
    }
    // A ski tour typed as a plan names its own pieces: when the place isn't found, they're looked for around the map.
    if (!at && sp === "ski" && (planAsk || planLike(q))) { const m = map.getCenter(); at = { c: [m.lat, m.lng], mid: true }; }
    if (!at && sp === "moto" && (planAsk || motoRide(q) || motoNamed(q, ((await motoRoutes()) || {}).routes || []).length)) {
      if (my !== token) return; const m = map.getCenter(); at = { c: [m.lat, m.lng], mid: true }; }
    if (!at) { if (p.headBack) p.headBack(); sendUse(0); out.innerHTML = `<p class="ask-note ask-warn">Couldn't find “${esc(p.place)}” on the map. Try the town's name, or move the map there and ask “near here”.</p>`; return; }
    out.innerHTML = `<p class="ask-wait">Looking ${at.you ? "around you" : at.mid ? "around the middle of the map" : "near " + esc(at.name)}…</p>`;
    try { await ANSWER[sp](p, at, out, () => my !== token); if (my === token) sendUse(out.querySelectorAll("button").length); }
    catch (e) { if (my === token) { sendUse(0); out.innerHTML = `<p class="ask-note ask-warn">Something went wrong (${esc(e.message || e)}). Try again.</p>`; } }
  }

  // ---------- reading the question ----------
  // The AI, in the photo function (supabase/functions/which-trail, mode "ask"). Its answer, or why not.
  let aiOff = "";
  async function aiParse(q, sport) {
    if (aiOff) return { ok: false, why: aiOff };
    // Google's AI only after a yes (welcome.js tfAiConsent); without it the words are read on the phone.
    if (window.tfAiConsent && !(await window.tfAiConsent.ask("ask"))) return { ok: false, off: true, why: "Google's AI is off, so your words were read on the phone." };
    const acct = window.tfAccount;
    try {
      if (!acct || !acct.enabled) return { ok: false, why: "The AI isn't available here." };
      await acct.load();
      if (!acct.client) return { ok: false, why: "The AI isn't available here." };
      const { data, error } = await acct.client.functions.invoke(AI_FN, { timeout: 25000, body: { mode: "ask", q, sport, today: localDay() } });
      if (error) {
        const st = error.context && error.context.status;
        let msg = "";
        try { msg = (await error.context.json()).error || ""; } catch {}
        // An older copy of the function takes every question for a picture: "no picture".
        if (st === 400 && /picture/i.test(msg)) { aiOff = "The AI needs a small update first."; return { ok: false, why: aiOff }; }
        if (st === 429) return { ok: false, why: msg ? msg[0].toUpperCase() + msg.slice(1) + "." : "The AI's questions for today are used up." };
        return { ok: false, why: "The AI didn't answer." };
      }
      return data && data.ok ? data : { ok: false, why: "The AI didn't answer." };
    } catch { return { ok: false, why: "The AI didn't answer (no signal?)." }; }
  }
  const blank = (sp) => ({ what: "", place: "", ll: null, near_me: false, date: localDay(), hours: 0, km: 0, km_away: 0, levels: [], loam: false, new_only: false, not_ridden: false, species: "", words: [], summary: "", sport: sp });
  const WHAT = { mtb: ["loop", "trails", "areas"], ski: ["tours", "huts", "avalanche"], hunt: ["spot"], fish: ["waters", "spot"], moto: ["routes", "spot"], hike: ["hikes"] };
  function fromAi(a, q, sp) {
    const p = { ...blank(sp), ...a, sport: sp, q };
    if (!WHAT[sp].includes(p.what)) p.what = localParse(q, sp).what;
    // The place read here when the AI didn't name one (it sometimes keeps it for the summary only).
    if (!p.place && !p.near_me) { const l = localParse(q, sp); p.place = l.place; }
    if (p.date < localDay()) p.date = localDay();
    return p;
  }
  // Animals people ask for in Hunting: the word asked, and the names the provinces' season tables use for it.
  const BIRDS = /grouse|ruffed|spruce|ptarmigan|pheasant|turkey|duck|geese|goose|brant|partridge|pigeon|dove|crane|snipe|coot|woodcock|quail|game bird/i;
  const HUNTED = [[/\bbirds?\b|\bwaterfowl\b/, BIRDS], [/\bmule deer\b|\bblack[- ]?tail/, /mule deer/i], [/\bwhite[- ]?tail/, /white-tailed deer/i], [/\bdeer\b|\bbucks?\b/, /deer/i], [/\belk\b/, /\belk\b/i], [/\bmoose\b/, /moose/i],
    [/\bbears?\b/, /\bbear/i], [/\bcougars?\b/, /cougar/i], [/\bwol(f|ves)\b/, /wolf/i], [/\bcoyotes?\b/, /coyote/i], [/\bsheep\b|\bbighorn/, /sheep/i], [/\bgoats?\b/, /goat/i], [/\bcaribou\b/, /caribou/i],
    [/\bgrouse\b/, /grouse|ruffed|spruce/i], [/\bbison\b|\bbuffalo\b/, /bison/i], [/\blynx\b/, /lynx/i], [/\bbobcats?\b/, /bobcat/i], [/\bracc?oons?\b/, /raccoon/i], [/\bfox(es)?\b/, /\bfox\b(?! squirrel)/i], [/\bcranes?\b/, /crane/i], [/\bpartridges?\b/, /partridge/i], [/\bsquirrels?\b/, /squirrel/i], [/\bpronghorns?\b|\bantelopes?\b/, /pronghorn/i], [/\bcrows?\b/, /crow/i], [/\bptarmigans?\b/, /ptarmigan/i], [/\bducks?\b/, /duck/i], [/\bgoose\b|\bgeese\b/, /geese|goose|brant/i], [/\bturkeys?\b/, /turkey/i], [/\bpheasants?\b/, /pheasant/i], [/\bhares?\b|\brabbits?\b/, /\bhare|cottontail|rabbit/i]];
  const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const SPECIES = /\b(elk|moose|deer|mule deer|white-?tailed deer|whitetail|black bear|bear|cougar|wolf|coyote|bighorn|sheep|mountain goat|goat|caribou|grouse|ptarmigan|duck|goose|turkey|pheasant|rabbit|hare|rainbow trout|cutthroat|bull trout|brook trout|lake trout|brown trout|trout|kokanee|char|salmon|chinook|coho|steelhead|walleye|pike|bass|perch|whitefish|sturgeon|halibut|lingcod|rockfish|crab|prawn)s?\b/;
  // The riding areas' names (data/riding-areas.json), longest first, loaded once in the background.
  let AREA_NAMES = [];
  fetch("data/riding-areas.json").then((r) => r.json()).then((f) => { AREA_NAMES = (f.areas || f || []).map((a) => a.name).filter((n) => n && n.length >= 4).sort((a, b) => b.length - a.length); }).catch(() => {});
  const areaNames = () => AREA_NAMES;
  // A simpler read of the words, here: used when the AI isn't there.
  function localParse(q, sp) {
    const p = blank(sp), s = q.toLowerCase().replace(/[’']/g, "'");
    p.q = q;
    // The day
    const today = localDay(), wd = new Date().getDay();
    let m;
    if (/\btomorrow\b/.test(s)) p.date = addDays(today, 1);
    else if ((m = s.match(/\bin (\d) days?\b/))) p.date = addDays(today, +m[1]);
    // "this weekend" asked on a Saturday or a Sunday is today (on a Sunday it used to be the next Saturday); "next
    // weekend" asked then is the Saturday after (MTB bug hunt pass 5, 2026-12-18, C10).
    else if (/\bweekend\b/.test(s)) { const nx = /\bnext weekend\b/.test(s); p.date = addDays(today, wd === 0 ? (nx ? 6 : 0) : wd === 6 ? (nx ? 7 : 0) : 6 - wd); }
    else { const i = DAYS.findIndex((d) => new RegExp(`\\b${d}\\b`).test(s)); if (i >= 0) p.date = addDays(today, (i - wd + 7) % 7); }
    // How long
    // "1h30", "2 h 15": hours and minutes (C10: it was not read as a time). Not "2 h 20 km".
    if ((m = s.match(/\b(\d+)\s*h\s*([0-5]\d)(?:\s*(?:m|min|mins|minutes))?\b(?!\s*k)/))) p.hours = Math.round((+m[1] + +m[2] / 60) * 4) / 4;
    else if ((m = s.match(/(\d+(?:[.,]\d+)?)\s*(?:-|\s)?\s*(?:h|hr|hrs|hour|hours)\b/))) p.hours = +m[1].replace(",", ".");
    else if ((m = s.match(/(\d+)\s*(?:-|\s)?\s*(?:min|mins|minutes)\b/))) p.hours = Math.round((+m[1] / 60) * 4) / 4;
    else if (/\bhalf[- ]day\b/.test(s)) p.hours = 4;
    else if (/\b(an|one) hour\b/.test(s)) p.hours = 1;
    else if (/\bfull[- ]day\b|\ball[- ]day\b/.test(s)) p.hours = 6;
    // "within 10 km" is how far away; "up to 20 km" is the ride's length, read below (C10).
    if ((m = s.match(/\b(within|less than \d+ ?km from)\s*(\d+)\s*km\b/))) p.km_away = +m[2];
    else if ((m = s.match(/(\d+(?:[.,]\d+)?)\s*(?:-|\s)?\s*(?:km|kms|kilomet\w*)\b/))) p.km = +m[1].replace(",", ".");
    // Levels
    const lv = new Set();
    if (/\bdouble[- ]black\b|\bexpert\b|\bpro line\b|\bgnar/.test(s)) lv.add("dbl");
    if (/\bblack\b/.test(s.replace(/double[- ]black/g, "")) || /\bhard\b|\btechnical\b|\btech\b|\badvanced\b|\bchallenging\b|\bcomplex\b/.test(s)) lv.add("black");
    if (/\bblue\b|\bintermediate\b|\bmoderate\b|\bmedium\b/.test(s)) lv.add("blue");
    if (/\bgreen\b|\beasy\b|\bbeginner\b|\bsimple\b|\bmellow\b|\bchill\b/.test(s)) lv.add("green");
    p.levels = [...lv];
    p.loam = /\bloam|\btacky\b|\bhero dirt\b|\bprime\b|\bperfect dirt\b|\bgood dirt\b|\bconditions\b/.test(s);
    p.new_only = /\bnew\b(?! to me)|\brecent(ly)?\b/.test(s) && !/\bnew to me\b/.test(s);
    p.not_ridden = /\b(havent|haven't|have not|never|not yet) (ridden|ride|done|been)\b|\bnew to me\b|\bunridden\b/.test(s);
    if ((m = s.match(SPECIES))) p.species = m[1];
    // What
    // A loop when a ride length or time was read, not for any "km": "trails within 10 km" asks for trails (C10).
    if (sp === "mtb") p.what = /\bloop\b|\bride of\b|\bhour\b|\bhours\b|\d\s*h\b|\bmin/.test(s) || p.km > 0 || p.hours > 0 ? "loop" : /\bwhere (to|should|can|do) (i |we )?ride\b|\bwhich area|\bareas?\b|\bride today\b/.test(s) ? "areas" : "trails";
    else if (sp === "ski") p.what = /\bhut|\bcabin/.test(s) ? "huts" : /\bavalanche|\bavy\b|\bdanger\b/.test(s) ? "avalanche" : "tours";
    else if (sp === "hunt") p.what = "spot";
    else if (sp === "hike") p.what = "hikes";
    else if (sp === "fish") p.what = /\brule|\bregulation|\blimit\b|\bseason\b|\bopen\b|\bclosed?\b|\blicen/.test(s) ? "spot" : "waters";
    else p.what = /\bgas\b|\bfuel\b|\bcamp|\bride here\b|\bhot spring/.test(s) ? "spot" : "routes";
    p.words = ["views", "flowy", "jumps", "lake", "quiet", "dirt", "paved", "gravel", "nordic", "snowshoe", "snowmobile", "classic", "skate", "waterfall", "falls", "view", "summit", "peak", "hut", "camp"].filter((w) => s.includes(w));
    // The place: after near, around, close to, at, by or in (in only before a capital: "in prime loam" isn't a place).
    p.near_me = /\b(near|around|close to) (me|here|us)\b|\bnearby\b|\bclose by\b/.test(s);
    if (!p.near_me) {
      const STOP = "today|tomorrow|tonight|this|next|on|with|for|in|under|over|within|that|which|i|we|and|or|the weekend|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday|loop|trails?|please";
      const W = "(?!(?:I|Today|Tomorrow|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\\b)[A-ZÀ-Ý][\\w'’.-]*";
      const cap = q.match(new RegExp(`\\b(?:near|around|close to|at|by|in|from|to)\\s+(${W}(?:\\s+(?:${W}|de|du|des|la|le|of))*)`));
      const low = s.match(new RegExp(`\\b(?:near|around|close to)\\s+([a-zà-ÿ][a-zà-ÿ'.-]*(?:\\s+(?!(?:${STOP})\\b)[a-zà-ÿ][a-zà-ÿ'.-]*){0,3})`));
      // Skiing: "ski on microwave ridge", "a tour on Mount Rohr": the place after "on" (only after a ski word: "on
      // saturday" isn't a place).
      const on = sp === "ski" && s.match(new RegExp(`\\b(?:ski|skiing|tour|touring|tours|skin|go|lap|laps) on (?:the )?((?!(?:${STOP})\\b)[a-zà-ÿ][a-zà-ÿ'.-]*(?:\\s+(?!(?:${STOP})\\b)[a-zà-ÿ][a-zà-ÿ'.-]*){0,3})`));
      p.place = ((cap && cap[1]) || (low && low[1]) || (on && on[1].replace(/\b\w/g, (c) => c.toUpperCase())) || "").replace(/\s+(?:de|du|des|la|le|of)$/i, "").trim();
      // A riding area's name typed in lower case ("easy loop at lost lake"): read as the place, not "near you" (Fable MTB
      // review 2026-12-04). Longest name first, so "Lost Lake" wins over "Lake".
      if (!p.place && sp === "mtb") { const n = areaNames().find((n) => new RegExp(`\\b${n.toLowerCase().replace(/[’']/g, "'").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(s)); if (n) p.place = n; }
    }
    return p;
  }
  const LV = { green: ["●", "#2f9e44", "Green"], blue: ["■", "#1c6fe0", "Blue"], black: ["◆", "#1b1b1b", "Black"], dbl: ["◆◆", "#d6202a", "Double black"], pro: ["▲", "#e8590c", "Pro line"] };
  const hrs = (h) => { const m = Math.round(h * 60); return m % 60 ? (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`) : `${m / 60} h`; };
  function chipsOf(p, sp) {
    const out = [];
    out.push(p.near_me || !p.place ? "📍 Near you" : `📍 ${p.place}`);
    if (p.date !== localDay() || p.loam) out.push(`📅 ${dayName(p.date)[0].toUpperCase() + dayName(p.date).slice(1)}`);
    if (p.hours) out.push(`⏱ ${hrs(p.hours)}`);
    if (p.km) out.push(`↔ ${p.km} km`);
    if (p.km_away) out.push(`within ${p.km_away} km`);
    if (sp === "hike") p.levels.forEach((l) => out.push(["Easy", "Moderate", "Hard", "Expert"][["green", "blue", "black", "dbl"].indexOf(l)]));
    if (sp === "mtb" || sp === "ski") p.levels.forEach((l) => out.push(sp === "ski" ? ["Simple", "Challenging", "Complex", "Complex"][["green", "blue", "black", "dbl"].indexOf(l)] : LV[l][2]));
    if (p.loam && sp === "mtb") out.push("🤎 Prime loam");
    if (p.new_only) out.push("✨ New");
    if (p.not_ridden && sp === "mtb") out.push("Not ridden yet");
    if (p.species) out.push(p.species[0].toUpperCase() + p.species.slice(1));
    return out;
  }
  function summaryOf(p, sp) {
    const what = { loop: "Loops", trails: "Trails", areas: "Where to ride", tours: "Tours", huts: "Huts", avalanche: "The avalanche forecast", spot: sp === "hunt" ? "Hunting seasons and rules" : sp === "fish" ? "Fishing rules and conditions" : "What's there", waters: "Waters to fish", hikes: "Hikes", routes: "ADV routes" }[p.what] || "What there is";
    return `${what} ${p.near_me || !p.place ? "near you" : "near " + p.place}`;
  }

  // ---------- the place ----------
  let areasP = null;
  const ridingAreas = () => areasP || (areasP = fetch("data/riding-areas.json").then((r) => r.json()).then((f) => (f.areas || []).filter((a) => Array.isArray(a.c))).catch(() => { areasP = null; return []; }));
  function youOr() {
    const T = window.tfToday, ll = T && T.you();
    if (ll) return Promise.resolve({ c: [ll.lat, ll.lng], you: true });
    const mid = () => { const m = map.getCenter(); return { c: [m.lat, m.lng], mid: true }; };
    if (!navigator.geolocation) return Promise.resolve(mid());
    return new Promise((ok) => navigator.geolocation.getCurrentPosition((x) => ok({ c: [x.coords.latitude, x.coords.longitude], you: true }), () => ok(mid()), { timeout: 8000, maximumAge: 600000 }));
  }
  // Skiing: the backcountry areas (data/ski-areas.json, "Backcountry areas across Canada") by their name or their
  // region, spelling slips and all (alex 2026-11-06: "Plan a backcountry day in the duffys" went to a Duffy Lake near
  // Kamloops, the place search's only Canadian "Duffy Lake", and found no tours). A region is the middle of its areas,
  // with a radius that takes them all in.
  let skiAreasP = null;
  const skiAreas = () => skiAreasP || (skiAreasP = fetch("data/ski-areas.json").then((r) => r.json()).then((d) => (d.areas || []).filter((a) => a.lat != null)).catch(() => { skiAreasP = null; return []; }));
  const FILL = new Set(["the", "a", "lake", "lakes", "road", "rd", "hwy", "highway", "area", "areas", "backcountry", "zone", "zones", "peak", "peaks", "mount", "mt", "mountain", "mountains", "range", "ski", "skiing", "touring", "tour", "tours", "bc", "of", "and", "in", "near", "around", "park", "region", "day"]);
  const stem = (w) => (w.length > 4 && /s$/.test(w) && !/ss$/.test(w) ? w.slice(0, -1) : w);
  const slip = (a, b) => {   // one letter added, left out or changed, on words of 5 letters or more
    if (a === b) return true;
    if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, e = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++e > 1) return false;
      if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
    }
    return e + (a.length - i) + (b.length - j) <= 1;
  };
  const wordsOf = (s) => norm(s).split(" ").filter(Boolean).map(stem);
  const namedBy = (want, name) => { const have = wordsOf(name); return want.every((w) => have.some((h) => slip(w, h))); };
  async function skiAreaOf(place) {
    const want = wordsOf(place).filter((w) => !FILL.has(w) && w.length >= 3);
    if (!want.length) return null;
    const areas = await skiAreas();
    // The region first ("the duffys": all four Duffey areas), then one area ("Joffre", "Marriott Basin").
    const reg = areas.filter((a) => a.region && (namedBy(want, a.region) || (a.sub && namedBy(want, a.sub))));
    const regName = reg.length && reg[0].region;
    const inReg = reg.filter((a) => a.region === regName);
    // A region of one area is often a town too (Pemberton, Kamloops): the town, by the place search, not that one area.
    if (inReg.length > 1) {
      const c = [inReg.reduce((s, a) => s + a.lat, 0) / inReg.length, inReg.reduce((s, a) => s + a.lon, 0) / inReg.length];
      const R = Math.max(25, Math.ceil(Math.max(...inReg.map((a) => kmTo(c, [a.lat, a.lon]))) + 15));
      return { c, name: regName, R, region: true };
    }
    const a = areas.find((x) => namedBy(want, x.name) || namedBy(want, x.id.replace(/-/g, " ")));
    return a ? { c: [a.lat, a.lon], name: a.name } : null;
  }
  // "in the duffys", "in the Chic-Chocs": the words after "in the" at the end of a ski question, tried only against
  // the backcountry areas (never the place search: "in the trees", "in the alpine").
  const inThe = (q) => { const m = norm(q).match(/\b(?:in|at|to|around) the ([a-z][a-z ]{2,30})$/); return m ? m[1] : ""; };

  // The place named: a riding area or zone by its name, else the place search (OpenStreetMap), else the AI's own spot.
  // A place typed glued together, "microwaveridge", "mountrohr" (alex 2026-11-11: "i wan to ski on microwaveridge"
  // landed on Kafir Peak): the ridge, peak, lake or the like apart, so the place search finds Microwave Ridge.
  const GLUED = /([a-zà-ÿ]{3,}?)(ridge|peak|mountain|glacier|icefield|lake|creek|basin|valley|bowl|couloir|pass|col|hut|cabin)$/i;
  const unglue = (place) => String(place || "").split(/\s+/).map((w) => {
    let m = w.match(/^(mount)(?!ain)([a-zà-ÿ]{3,})$/i);
    if (m) return m[1] + " " + m[2][0].toUpperCase() + m[2].slice(1);
    m = !/(bridge|tridge|rridge|flake|tocol|compass|bypass|overpass|underpass|trespass)$/i.test(w) && w.match(GLUED);
    return m ? m[1] + " " + (w[0] === w[0].toUpperCase() ? m[2][0].toUpperCase() + m[2].slice(1) : m[2]) : w;
  }).join(" ");
  async function whereOf(p) {
    if (p.place) p.place = unglue(p.place);
    if (p.sport === "ski" && !p.near_me && !p.place && inThe(p.q)) { const a = await skiAreaOf(inThe(p.q)); if (a) { p.place = a.name; return a; } }
    if (p.near_me || !p.place) return youOr();
    const n = norm(p.place);
    if (p.sport === "mtb") {
      const a = (await ridingAreas()).find((x) => norm(x.name) === n);
      if (a) return { c: a.c, name: a.name, area: a };
    }
    // Skiing: a resort by its name ("Blackcomb", "Blackcomb Mountain", "Blackcomb slackcountry") before the place
    // search, which once answered a mountain bike jump park for Blackcomb Mountain.
    if (p.sport === "ski") {
      const SKIW = new Set(["mount", "mt", "mountain", "resort", "ski", "area", "hill", "slack", "country", "slackcountry", "backcountry", "side", "the", "de", "du", "station", "mont"]);
      const w = n.split(" ").filter((x) => x && !SKIW.has(x));
      const rs = w.length ? await fetch("data/ski-lifts.json?v=4230").then((r) => r.json()).then((d) => Object.values(d.resorts || {})).catch(() => []) : [];
      const hit = rs.find((r) => r.name && w.every((x) => norm(r.name).split(" ").includes(x)));
      if (hit) return { c: [hit.lat, hit.lon], name: hit.name };
      const a = await skiAreaOf(p.place);
      if (a) return a;
    }
    const ps = window.tfPlaceSearch;
    if (ps) {
      const hits = await Promise.race([ps.search(p.place).catch(() => null), new Promise((r) => setTimeout(() => r(null), 8000))]);
      // A ski question never lands on a bike park, a skate park or a pump track.
      const ok = (x) => p.sport !== "ski" || !/\bbike|\bjump park|\bskate|\bpump track|\bbmx\b/i.test(x.name + " " + (x.sub || ""));
      // The place by the name typed before the service's first hit (alex 2026-11-10: "ski on microwave ridge" looked
      // near Kafir Peak, the peak on that ridge, which the search lists first).
      const same = (x) => norm(x.name) === n || norm(x.name).replace(/ /g, "") === n.replace(/ /g, "");
      const h = hits && (hits.find((x) => x.ca && ok(x) && same(x)) || hits.find((x) => x.ca && ok(x)) || (!p.ll && (hits.find((x) => ok(x) && same(x)) || hits.find(ok))));
      // A mountain, ridge, pass, glacier or the like: a spot to ski on, not a town to look around.
      if (h) return { c: [h.lat, h.lon], name: h.name, bb: h.bb, kind: h.kind, spot: /^(Mountain|Ridge|Pass|Glacier|Plateau|Valley|Mountain range)$/.test(h.kind || "") };
    }
    if (p.ll) return { c: p.ll, name: p.place };
    return null;
  }

  // ---------- the answers ----------
  const lvGlyph = (k) => (LV[k] ? `<span class="ask-lv" style="color:${LV[k][1]}" title="${LV[k][2]}">${LV[k][0]}</span>` : "");
  const LOAM = [[20, "Low moisture", "#d9a35a"], [40, "Tacky", "#5aa86a"], [60, "Prime", "#3f8f8c"], [80, "Wet", "#3b6fb0"], [101, "Saturated", "#33468f"]];
  const loamLv = (v) => LOAM.find((l) => v < l[0]);
  const loamDot = (v) => `<i class="ask-dot" style="background:${v == null ? "#8a8f98" : loamLv(v)[2]}"></i>`;
  const isPrime = (v) => v != null && v >= 40 && v < 60;
  const listHtml = (rows) => `<ol class="ask-list">${rows.map((r, i) => `<li><button type="button" data-i="${i}"><b>${r.title}</b><small>${r.sub}</small></button></li>`).join("")}</ol>`;
  const wire = (el, rows) => el.querySelectorAll("ol.ask-list button[data-i]").forEach((b) => b.addEventListener("click", () => { close(); rows[+b.dataset.i].go(); }));
  const nearName = (at) => (at.you ? "you" : at.mid ? "the middle of the map" : at.name);

  // ---------- Skiing: a tour typed as the plan of the day ----------
  // alex 2026-11-05: "i want to plan a tour in blackcomb slack country and ride doa starting from the top of showcase
  // and finish in lakeside bowl", then "could be nice to type your plan of the day and it creates the route for you".
  // The words are cut into steps (start, the lines skied or climbed in order, the finish), each named piece is found
  // near the place among the lifts (data/ski-lifts.json), the slackcountry lines (data/slackcountry.json) and every
  // named ski route (tours, resort runs, off-piste bowls: winter.js), and the pieces become a Plan a tour: the lines as
  // drawn, the 🛡 Safest way between them for today's forecast.
  const PLAN_LIKE = /\bplan\b|\bstart|\bstrat|\bbegin|\bfinish|\bend(?:ing)? (?:in|at|up|on)\b|\bthen\b|\bvia\b|\bfrom the (?:top|bottom)\b|\btop of\b|\bdrop (?:in|into)\b|\b(?:the|far) end of\b/i;
  const planLike = (q) => PLAN_LIKE.test(q || "");
  const K_START = "start(?:ing)?|strat(?:ing)?|begin(?:ning)?|from|leav(?:e|ing)";
  const K_END = "finish(?:ing)?|end(?:ing)?(?: up)?|come out|coming out|exit(?:ing)?|get(?:ting)? out|back (?:to|in|at)";
  const K_UP = "skin(?:ning)?(?: up)?|climb(?:ing)?|bootpack(?:ing)?|hike|hiking|walk(?:ing)? up|go(?:ing)? up|ride (?:up )?the lift|take the lift";
  const K_VIA = `${K_UP}|ride|riding|ski|skiing|board|boarding|do|doing|take|taking|drop(?:ping)?(?: in(?:to)?)?|via|through`;
  function planSteps(q, loose) {
    let s = " " + q.toLowerCase().replace(/[’']/g, "'").replace(/[.,;!?]+/g, " , ") + " ";
    // When is for the forecast, not a place (alex 2026-11-08: "I want to go skiing at the end of Brandywine Meadow
    // tomorrow" made "the" a place to find and the meadows a one-point tour).
    s = s.replace(/\s(?:today|tomorrow|tonight|this (?:morning|afternoon|weekend)|(?:on |next |this )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|the day after tomorrow)(?=\s)/g, " ");
    // "(go to / ski at) the end of Brandywine Meadows": the far end of it is where you finish; "the start of" where you start.
    s = s.replace(/\s(?:(?:at|to|until|till|up to)\s+)?the (?:far )?end of\s/g, " finish at far-end ").replace(/\s(?:(?:at|from)\s+)?the (?:start|beginning) of\s/g, " start at ");
    // A cut before each step word, and at "and" / commas.
    s = s.replace(new RegExp(`\\s(${K_START}|${K_END}|${K_VIA})(?=\\s)`, "g"), " | $1").replace(/\s(?:and then|and|then|after that|,)(?=\s)/g, " | ");
    const out = [];
    for (let c of s.split("|").map((x) => x.trim()).filter(Boolean)) {
      let m, kind = null, up = false;
      if ((m = c.match(new RegExp(`^(?:${K_START})\\b`)))) kind = "start";
      else if ((m = c.match(new RegExp(`^(?:${K_END})\\b`)))) kind = "end";
      else if ((m = c.match(new RegExp(`^(?:${K_VIA})\\b`)))) { kind = "via"; up = new RegExp(`^(?:${K_UP})\\b`).test(c); }
      if (!kind && loose && c.length > 2 && !/^(?:i|i'd|i'm|we|plan|planning|let's|make|a|an|my|tour|touring|go|want)\b/.test(c)) { kind = "via"; m = [""]; }   // from Plan a tour: a bare name ("DOA and Lakeside Bowl") is a line to ski
      if (!kind) continue;
      let n = c.slice(m[0].length).trim(), pos = "";
      for (let k = 0; k < 4; k++) n = n.replace(/^(?:from|at|on|in|into|to|by|of|off|up|down|the|a|an|with|out)\s+/, "");
      if ((m = n.match(/^far-end\s+(?:the\s+)?/))) { pos = "far"; n = n.slice(m[0].length); }
      else if ((m = n.match(/^(top|bottom|base|summit|end|start)\s+(?:of\s+)?(?:the\s+)?/))) { pos = /top|summit|start/.test(m[1]) ? "top" : "bottom"; n = n.slice(m[0].length); }
      n = n.replace(/\s+(?:today|tomorrow|please|and|then|run|line|in the (?:morning|afternoon))$/g, "").trim();
      if (!n || /^(?:a |my |our )?(?:tour|ski tour|day|lap|it|there|here|plan)$/.test(n) || n.length < 2) continue;
      // Only small words left ("skiing at the"): no name there.
      if (n.split(/\s+/).every((w) => /^(?:the|a|an|at|to|in|on|of|it|there|here|some|go|going|ski|skiing|tour|touring|want|i|we|me|us|for|day|and)$/.test(w))) continue;
      if (/^the (?:car|parking|lot)|^(?:parking|car|the road)$/.test(n)) continue;
      // "the bottom of Poop Chutes on Glacier Road": the name, then where it is (a hint, also used when the name isn't found).
      let hint = "";
      if ((m = n.match(/^(.+?)\s+(?:on|onto|at|by|near|above|below|beside|next to|along)\s+(?:the\s+)?(.{2,})$/))) { n = m[1].trim(); hint = m[2].trim(); }
      out.push({ kind, name: n, hint, pos, up, lift: /\b(?:chair|chairlift|lift|gondola|t ?-?bar|express|quad)\b/.test(n) });
    }
    return out;
  }
  let liftsP = null, slackP = null;
  const liftsList = () => liftsP || (liftsP = fetch("data/ski-lifts.json?v=4230").then((r) => r.json()).then((d) => d.lifts || []).catch(() => { liftsP = null; return []; }));
  const slackList = () => slackP || (slackP = fetch("data/slackcountry.json").then((r) => r.json()).then((d) => (d.resorts || []).flatMap((rs) => (rs.lines || []).map((l) => ({ ...l, resort: rs.name })))).catch(() => { slackP = null; return []; }));
  const pairs = (flat) => { const o = []; for (let i = 0; i + 1 < flat.length; i += 2) o.push([flat[i], flat[i + 1]]); return o; };
  // How well a name typed matches a name on the map: 3 the same, 2.5 the same before its brackets or its short name,
  // 2 every word there (a word of 4+ letters may be one letter off), 0 not it.
  // A word typed close enough to a word on the map: a letter or two off by length (alex 2026-11-05: "7th even" is the
  // 7th Heaven chair), also said the way it sounds (a silent h dropped: "even" / "heaven").
  const lev = (a, b) => {
    const d = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      let prev = d[0]; d[0] = i;
      for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; }
    }
    return d[b.length];
  };
  const close1 = (a, b) => {
    if (a === b) return true;
    if (/^\d/.test(a) || /^\d/.test(b)) return a.replace(/(st|nd|rd|th)$/, "") === b.replace(/(st|nd|rd|th)$/, "");   // 7th = 7
    const n = Math.max(a.length, b.length), max = n >= 7 ? 2 : n >= 4 ? 1 : 0;
    if (!max) return false;
    const sound = (w) => w.replace(/^h/, "").replace(/ph/g, "f").replace(/(.)\1/g, "$1");
    return lev(a, b) <= max || lev(sound(a), sound(b)) <= 1;
  };
  const GENERIC = new Set(["the", "lift", "chair", "run", "line", "trail", "route", "mount", "mt", "mountain", "bowl", "express", "t", "bar"]);
  function nameScore(typed, ...names) {
    const t = norm(typed);
    let best = 0;
    for (const nm of names) {
      if (!nm) continue;
      const n = norm(nm), lead = norm(String(nm).split("(")[0]);
      if (n === t) return 3;
      if (lead === t) best = Math.max(best, 2.5);
      const tw = t.split(" ").filter((w) => !GENERIC.has(w)), nw = n.split(" ");
      if (!tw.length) continue;
      // DOA = Down, Over and Around: the initials count too.
      if (tw.length === 1 && tw[0].length >= 2 && tw[0].length <= 5 && nw.filter((w) => !["and", "of", "the"].includes(w)).map((w) => w[0]).join("") === tw[0]) best = Math.max(best, 2.2);
      // Every word typed is there: 2, less a little for each other word in the name (min 1.8) and each word only close.
      if (tw.every((w) => nw.some((x) => close1(w, x)))) best = Math.max(best, Math.max(1.8, 2 - (nw.length - tw.length) * 0.02) - tw.filter((w) => !nw.includes(w)).length * 0.1);
    }
    return best;
  }
  async function planPieces(steps, c) {
    const S = window.tfSki.trip;
    const [lifts, slack, routes] = await Promise.all([liftsList(), slackList(), S.namedNear(c, 30).catch(() => [])]);
    const R = 30;
    const cands = [
      ...lifts.filter((l) => l.g && l.g.length > 1 && kmTo(l.g[0], c) < R).map((l) => ({ kind: "lift", name: l.n, alt: l.st, lines: [l.g], what: "lift" })),
      ...slack.filter((l) => l.g && l.g.ski && kmTo([l.g.ski[0], l.g.ski[1]], c) < R).map((l) => ({ kind: "slack", name: l.name, alt: l.short, lines: [pairs(l.g.ski)], what: "slackcountry line", diff: l.diff })),
      ...routes.map((r) => ({ kind: r.area ? "area" : r.type === "resort" ? "run" : "route", name: r.name, alt: r.aka, lines: r.lines.map((ln) => ln.map((p) => [p[0], p[1]])), what: r.area ? "bowl" : r.type === "resort" ? "run" : r.type === "offpiste" ? "off-piste" : "ski route", diff: r.diff, rid: r.id })),
    ];
    // What each kind of step looks for first: a start or finish at the top/bottom of something is most often a lift;
    // a line skied is a slackcountry line or a route; a finish "in" something is most often a bowl or a run.
    const PREF = { start: { lift: 0.3, run: 0.1, area: 0.1 }, via: { slack: 0.4, route: 0.25, run: 0.2, area: 0.15 }, end: { area: 0.3, run: 0.2, lift: 0.05 } };
    // How far a piece is from a point (km), from a few of its points.
    const away = (x, ref) => { let m = Infinity; for (const ln of x.lines) { const k = Math.max(1, Math.ceil(ln.length / 12)); for (let i = 0; i < ln.length; i += k) m = Math.min(m, kmTo(ln[i], ref)); m = Math.min(m, kmTo(ln[ln.length - 1], ref)); } return m; };
    // The best piece for a name: how well it's named, what the step looks for, then how near (to the place, then to the
    // tour's other pieces and the "on Glacier Road" hint: 0.1 a km, so the Glacier Road by the Poop Chutes, not 3 km on).
    const pick = (name, st, refs) => {
      let best = null;
      for (const x of cands) {
        const sc = nameScore(name, x.name, x.alt);
        if (sc < 1.5) continue;
        const d = refs.length ? Math.min(...refs.map((r) => away(x, r))) / 10 : away(x, c) / 200;
        const v = sc + (PREF[st.kind][x.kind] || 0) + (st.pos && x.kind === "lift" ? 0.2 : 0) + (st.lift && x.kind === "lift" ? 1 : 0) - d;
        if (!best || v > best.v) best = { v, x };
      }
      return best && best.x;
    };
    const mid = (x) => { const ln = x.lines[0]; return ln[Math.floor(ln.length / 2)]; };
    // First each step on its own (its name, else its "on ..." hint), then again near the others it goes with.
    let hits = steps.map((st) => pick(st.name, st, []) || null);
    const hintHit = steps.map((st) => (st.hint ? pick(st.hint, st, []) : null));
    hits = steps.map((st, i) => {
      if (!hits[i]) return hintHit[i] ? { x: hintHit[i], byHint: true } : null;
      const refs = [...(hintHit[i] ? hintHit[i].lines.flat() : []), ...hits.filter((h, j) => h && j !== i).map(mid)];
      return { x: (refs.length && pick(st.name, st, refs)) || hits[i] };
    });
    return steps.map((st, i) => {
      const h = hits[i];
      if (!h) return { ...st, miss: true };
      // Same-name pieces close by (a run mapped in parts): all of them, for its top and bottom.
      const near = h.x.lines.flat();
      const same = cands.filter((y) => y === h.x || (y.kind === h.x.kind && y.name === h.x.name && near.some((p) => away(y, p) < 0.3)));
      return { ...st, hit: h.x, lines: same.flatMap((y) => y.lines) };
    });
  }
  // The highest and lowest of a piece's points (heights from the terrain tiles, at most ~14 asked).
  async function hiLo(lines) {
    const all = lines.flat(), k = Math.max(1, Math.ceil(all.length / 14));
    const pts = all.filter((_, i) => i % k === 0 || i === all.length - 1);
    const e = await Promise.all(pts.map((p) => window.tfSki.trip.heightAt(p[0], p[1]).catch(() => null)));
    let hi = null, lo = null;
    pts.forEach((p, i) => { if (e[i] == null) return; if (!hi || e[i] > hi.e) hi = { p, e: e[i] }; if (!lo || e[i] < lo.e) lo = { p, e: e[i] }; });
    return { hi: hi || { p: pts[0] }, lo: lo || { p: pts[pts.length - 1] } };
  }
  // The longest piece of a line, as one list of points from start to end.
  const mainLine = (lines) => lines.slice().sort((a, b) => b.length - a.length)[0];
  // The snow line on a day (yyyy-mm-dd) at a place, in m: about 300 m under the freezing level when it snowed (like
  // Hiking's Snow line), the lowest of the last week up to that day, as snow that fell stays. null: no snow fell.
  async function snowLine(c, date) {
    const q = new URLSearchParams({ latitude: c[0].toFixed(3), longitude: c[1].toFixed(3), hourly: "freezing_level_height,snowfall", past_days: "7", forecast_days: "7", timezone: "auto" });
    const j = await fetch("https://api.open-meteo.com/v1/forecast?" + q).then((r) => (r.ok ? r.json() : null));
    const h = j && j.hourly;
    if (!h || !h.time) throw new Error("no weather");   // not read: never said to be "no snow"
    const to = date || localDay(), from = addDays(to, -7);
    let lo = null;
    h.time.forEach((t, i) => {
      const d = t.slice(0, 10), fz = h.freezing_level_height[i];
      if (d < from || d > to || fz == null || !(h.snowfall[i] > 0.1)) return;
      if (lo == null || fz - 300 < lo) lo = fz - 300;
    });
    return lo == null ? null : Math.max(0, Math.round(lo / 50) * 50);
  }
  // Where the car stops on the way to a trailhead: on the drivable roads near it (index.html's forest roads), the point
  // nearest the trailhead that's under the snow line. { p, name, what } or null when no roads are loaded there.
  // far: how far from it (km) a road can be, 3 by default (a trailhead is by its road).
  async function carStart(th, date, far = 3) {
    const nav = window.tfNav;
    if (!nav || !nav.roadsAlong) return null;
    const R = Math.max(6, far + 3);
    // The forest roads, and the paved public roads (alex 2026-11-11: the Microwave Ridge tour started on a forest road
    // 4.4 km away; Pemberton Portage Road, the paved road up the valley, passes about 3 km from the top).
    const T = window.tfSki && window.tfSki.trip;
    if (!window.tfFishRoute && T && T.loadJs) await T.loadJs("fish-route").catch(() => {});
    const FR = window.tfFishRoute;
    const [zs, line, pub] = await Promise.all([nav.roadsAlong([L.latLng(th[0], th[1]).toBounds(R * 2000 + 4000)]), snowLine(th, date).catch(() => undefined),
      FR && FR.publicRoads ? FR.publicRoads(th[0], th[1], Math.min(R, 10)).catch(() => []) : []]);
    const pts = [];
    if (pub.length) zs.push({ list: pub.map((r) => ({ ...r, pub: true })) });
    for (const z of zs) for (const r of z.list || []) {
      if (/^(closed|impass)$/.test(r.st || "") || !r.geom || r.geom.length < 2) continue;
      if (!r.geom.some((p) => kmTo(p, th) < R)) continue;
      for (let i = 1; i < r.geom.length; i++) {   // every ~100 m along it
        const a = r.geom[i - 1], b = r.geom[i], k = Math.max(1, Math.ceil(kmTo(a, b) / 0.1));
        for (let j = 0; j < k; j++) { const p = [a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]; if (kmTo(p, th) < R) pts.push({ p, r }); }
      }
    }
    if (!pts.length) return null;
    pts.sort((x, y) => kmTo(x.p, th) - kmTo(y.p, th));
    const near = pts.slice(0, 400);
    if (kmTo(near[0].p, th) > far) return null;   // no road reaches it
    const es = line == null ? [] : await Promise.all(near.map((x) => window.tfSki.trip.heightAt(x.p[0], x.p[1]).catch(() => null)));
    const ok = line == null ? near[0] : near.find((x, i) => es[i] != null && es[i] <= line);
    const pick = ok || near[near.length - 1];
    // A government road code ("R08938 251") isn't a name people know: a named road near it, else "the forest road".
    const named = (r) => r && r.name && !/^[A-Z]{0,2}\d[\w-]*(?:\s+(?:\d+|[A-Z0-9][A-Z0-9-]*))?$/.test(r.name.trim()) ? r.name : "";
    const nm = named(pick.r) || named((pts.find((x) => named(x.r) && !x.r.pub === !pick.r.pub && kmTo(x.p, pick.p) < 0.3) || {}).r) || (pick.r.pub ? "the paved road" : "the forest road");
    const at = line == null ? "" : ok === near[0] ? ` (under the forecast snow line, about ${line.toLocaleString("en-CA")} m)` : ` at the forecast snow line, about ${line.toLocaleString("en-CA")} m`;
    return { p: [+pick.p[0].toFixed(6), +pick.p[1].toFixed(6)], name: nm, what: line === undefined ? "where the road comes closest (the snow line couldn't be read: drag it to where the car stops)" : line == null ? "where the road comes closest (no snow on the roads in the forecast)" : `where you leave the car${at}: drag it if the road is open higher` };
  }
  async function planPts(pieces, date) {
    const pts = [], used = [];
    const near = (a, b, m) => map.distance([a[0], a[1]], [b[0], b[1]]) < m;
    const addPt = (p) => { const l = pts[pts.length - 1]; if (!l || !near(l, p, 60)) pts.push([p[0], p[1]]); };
    const addLine = (line, name) => {
      const l = pts[pts.length - 1];
      if (!l || !near(l, line[0], 60)) pts.push([line[0][0], line[0][1]]);
      pts.push([line[line.length - 1][0], line[line.length - 1][1], { via: line, name }]);
    };
    const order = [...pieces.filter((x) => x.kind === "start"), ...pieces.filter((x) => x.kind === "via"), ...pieces.filter((x) => x.kind === "end")];
    // Only where you go, on a ski route or tour ("the end of Brandywine Meadows"): start where you'd leave the car
    // (alex 2026-11-08: "it should place the start at the end of the nearest fsr based on the snow line level and put
    // the end at the top of the end of brandywine meadow. after the user can add and move the point"): on the roads near
    // the route's low end, the point closest to it that's still under the snow line (driving stops where the snow
    // starts). No roads loaded: the nearest trailhead parking, else the route's low end.
    let auto = null;
    const first = order.find((x) => !x.miss);
    if (first && first.hit.kind === "route" && !order.some((x) => x.kind === "start" && !x.miss)) {
      const ln = mainLine(first.lines), e = [ln[0], ln[ln.length - 1]];
      const [h0, h1] = await Promise.all(e.map((p) => window.tfSki.trip.heightAt(p[0], p[1]).catch(() => null)));
      const low = h0 != null && h1 != null && h1 < h0 ? e[1] : e[0];
      const st = await carStart(low, date).catch(() => null);
      if (st) {
        auto = { kind: "start", auto: true, hit: { kind: "road", name: st.name, what: st.what } };
        pts.push(st.p);
      } else {
        const parks = window.tfSki.trip.parkingNear ? await window.tfSki.trip.parkingNear(low, 5).catch(() => []) : [];
        const pk = parks.find((x) => kmTo([x.lat, x.lon], low) < 3);
        auto = { kind: "start", auto: true, hit: { kind: "park", name: pk ? pk.name || "Trailhead parking" : "the trailhead", what: pk ? "trailhead parking" : "the low end of " + first.hit.name } };
        pts.push(pk ? [pk.lat, pk.lon] : [low[0], low[1]]);
      }
      used.push(auto);
    }
    for (const pc of order) {
      if (pc.miss) continue;
      const x = pc.hit;
      used.push(pc);
      if (pc.kind === "via") {
        if (x.kind === "area") { const h = await hiLo(pc.lines); addPt(pc.up ? h.lo.p : h.hi.p); addPt(pc.up ? h.hi.p : h.lo.p); continue; }
        let line = mainLine(pc.lines).slice();
        if (x.kind === "slack") {
          // The line as it's skied (its drawn order). The way up to it is the 🛡 Safest way's (alex 2026-11-05: "a custom
          // route ... with the safest way to go uphill"), not the line's usual approach.
          addLine(line, x.alt || x.name);
          continue;
        }
        const [ea, eb] = await Promise.all([window.tfSki.trip.heightAt(line[0][0], line[0][1]).catch(() => null), window.tfSki.trip.heightAt(line[line.length - 1][0], line[line.length - 1][1]).catch(() => null)]);
        const upward = x.kind === "lift" || pc.up;
        if (ea != null && eb != null && (upward ? ea > eb : ea < eb)) line.reverse();
        if (line.length > 300) { const k = Math.ceil(line.length / 300); line = line.filter((_, i) => i % k === 0 || i === line.length - 1); }
        addLine(line, x.name);
        continue;
      }
      // A start or a finish: the top or bottom asked; else a start at the top (of a lift: where it drops you off) and a
      // finish at the bottom (of a bowl or run: where it comes out).
      // The far end: the end of it farthest from where the tour starts (a finish on the route the trailhead is on too).
      if (pc.pos === "far" || (pc.kind === "end" && auto && pc === first && !pc.pos)) {
        const ln = mainLine(pc.lines), ends = [ln[0], ln[ln.length - 1]];
        if (pts.length) { addPt(kmTo(ends[0], pts[0]) > kmTo(ends[1], pts[0]) ? ends[0] : ends[1]); continue; }
        const h = await hiLo(pc.lines); addPt(h.hi.p); continue;
      }
      const top = pc.pos ? pc.pos === "top" : pc.kind === "start";
      if (x.kind === "lift") { const g = mainLine(pc.lines); const [e0, e1] = await Promise.all([window.tfSki.trip.heightAt(g[0][0], g[0][1]).catch(() => null), window.tfSki.trip.heightAt(g[g.length - 1][0], g[g.length - 1][1]).catch(() => null)]); const hiEnd = e0 != null && e1 != null && e0 > e1 ? g[0] : g[g.length - 1]; addPt(top ? hiEnd : hiEnd === g[0] ? g[g.length - 1] : g[0]); continue; }
      // A finish "on" a run or road ("finish on Glacier Road"): where the tour reaches it, not its far bottom.
      if (pc.kind === "end" && !pc.pos && x.kind !== "area" && x.kind !== "lift" && pts.length) {
        const l = pts[pts.length - 1];
        let b = null, bd = Infinity;
        for (const p of pc.lines.flat()) { const d = kmTo(p, l); if (d < bd) { bd = d; b = p; } }
        if (b) { addPt(b); continue; }
      }
      const h = await hiLo(pc.lines);
      // A finish "in" a bowl: its middle, where you're in it, more than its lowest corner.
      if (pc.kind === "end" && x.kind === "area" && !pc.pos) { const all = pc.lines.flat(); addPt([(h.lo.p[0] * 2 + all.reduce((s, p) => s + p[0], 0) / all.length) / 3, (h.lo.p[1] * 2 + all.reduce((s, p) => s + p[1], 0) / all.length) / 3]); continue; }
      addPt(top ? h.hi.p : h.lo.p);
    }
    return { pts, used };
  }
  // The answer: the steps as read, and Make this tour.
  async function askPlan(p, at, out, stale) {
    const S = window.tfSki && window.tfSki.trip;
    if (!S || !S.namedNear || !S.planSet) return false;
    // From Plan a tour, a name without a step word ("DOA and Lakeside Bowl") is a line to ski, in that order.
    const steps = planSteps(p.q || "", !!p.plan);
    if (!steps.length) return false;
    out.innerHTML = `<p class="ask-wait">Finding ${esc(steps.map((x) => x.name).join(", "))}…</p>`;
    let pieces = await planPieces(steps, at.c);
    if (stale()) return true;
    // Nothing named there: the middle of the map (where the person is looking) before giving up.
    if (!pieces.some((x) => !x.miss) && !at.mid) {
      const m = map.getCenter(), mid = { c: [m.lat, m.lng], mid: true };
      if (kmTo(mid.c, at.c) > 20) { const again = await planPieces(steps, mid.c); if (stale()) return true; if (again.some((x) => !x.miss)) { pieces = again; at = mid; } }
    }
    const found = pieces.filter((x) => !x.miss);
    if (!found.length) return false;
    const { pts, used } = await planPts(pieces, p.date && p.date !== localDay() ? p.date : "");
    if (stale()) return true;
    const miss = pieces.filter((x) => x.miss);
    const lbl = (x) => {
      const h = x.hit, nm = esc(h.alt && h.kind === "slack" ? h.alt : h.name), pos = x.auto ? "" : x.pos === "far" ? "the end of " : x.pos === "top" ? "the top of " : x.pos === "bottom" ? "the bottom of " : x.kind === "start" && h.kind === "lift" ? "the top of " : "";
      const what = `<small>${esc(h.what)}${h.diff ? " · " + esc(h.diff) : ""}</small>`;
      return x.kind === "start" ? `<b>Start</b> at ${pos}${nm} ${what}` : x.kind === "end" ? `<b>Finish</b> ${pos ? "at " + pos : h.kind === "area" ? "in " : "at "}${nm} ${what}` : `<b>${x.up || h.kind === "lift" ? "Up" : "Ski"}</b> ${nm} ${what}`;
    };
    const ord = [...used.filter((x) => x.kind === "start"), ...used.filter((x) => x.kind === "via"), ...used.filter((x) => x.kind === "end")];
    // The heading says what was read: a tour from these pieces (not "Tours near you").
    const hd = dlg.querySelector(".ask-head .ask-said"), ch = dlg.querySelector(".ask-head .ask-chips");
    const short = (x) => (x.hit.kind === "slack" && x.hit.alt) || x.hit.name;
    if (hd) hd.textContent = `A tour ${ord.map((x) => (x.kind === "start" ? "from " : x.kind === "end" ? "to " : "via ") + short(x)).join(", ")}`;
    if (ch) ch.innerHTML = `<li>🗺 Plan a tour</li>${at.name ? `<li>📍 ${esc(at.name)}</li>` : ""}`;
    const ok = pts.length > 1;
    // A day asked ("tomorrow"): the less exposed way reads that day's avalanche forecast.
    const later = p.date && p.date !== localDay() ? p.date : "";
    if (ch && later) ch.insertAdjacentHTML("beforeend", `<li>📅 ${esc(dayName(later))}</li>`);
    out.innerHTML = `<h3>Your tour</h3><ol class="ask-plan">${ord.map((x) => `<li>${lbl(x)}</li>`).join("")}</ol>
      ${miss.length ? `<p class="ask-note ask-warn">Couldn't find ${miss.map((x) => `“${esc(x.name)}”`).join(", ")} near ${esc(nearName(at))}: left out. Add it by tapping the map once the tour is drawn.</p>` : ""}
      ${planBtns(ok, later)}`;
    wirePlan(out, pts, later);
    return true;
  }
  // Make this tour, with or without the less exposed way, and what that way weighs.
  function planBtns(ok, later) {
    return `${ok ? `<button type="button" class="ask-act" data-plan>🗺 Make this tour on the map</button>
      <button type="button" class="ask-act ask-act2" data-plan-safe>🗺 Make it with the less exposed way</button>
      <p class="ask-said">The less exposed way finds the way between the pieces (the climb too). It weighs:</p>
      <ul class="ask-why">
        <li><b>${later ? esc(dayName(later)).replace(/^./, (c) => c.toUpperCase()) + "'s" : "Today's"} avalanche danger</b> where you are${later ? " (when the forecast covers that day)" : ""}: alpine, treeline or below treeline</li>
        <li><b>Slope angle</b>: it avoids 30° to 45° where it can, the angles where most slab avalanches start</li>
        <li><b>Which way slopes face</b>: more care on the aspects of today's avalanche problems</li>
        <li><b>Time</b>: an estimate of about 430 m an hour up, slower in forest; it doesn't cross mapped open water or cliffs</li>
      </ul>
      <p class="ask-note">Your tour is kept in Saved. Its card shows each stretch and why it goes there. Drag, add or take away points with ✎ Edit my tour. No route is avalanche-safe: check the forecast and decide in the field.</p>`
      : `<p class="ask-note">That's only one point: say where you start and where you finish, or a line to ski.</p>`}`;
  }
  function wirePlan(out, pts, later) {
    const S = window.tfSki.trip;
    const b = out.querySelector("[data-plan]");
    if (b) b.addEventListener("click", () => { logUse("pick", "Ask plan"); close(); S.planSet(pts, later ? { date: later } : undefined); });
    // The same, with the less exposed way turned on for this tour in the same tap (alex 2026-11-07: fewer steps).
    const bs = out.querySelector("[data-plan-safe]");
    if (bs) bs.addEventListener("click", () => { logUse("pick", "Ask plan less exposed"); close(); S.planSet(pts, { safe: true, date: later }); });
  }

  // ---------- Skiing: a mountain or ridge with no tour mapped on it ----------
  // alex 2026-11-10 ("I want to go ski on microwave ridge" listed 45 tours near Kafir Peak, the closest 14 km away):
  // "if there is no ski route on the ridge, just bring us to the location and start a route from the closest FSR or
  // road from it". The map goes there with its pin, and the tour starts where the closest drivable road comes nearest
  // (under the snow line when it snowed) and ends at the top of the place. The tours nearby stay one tap away.
  async function spotTop(at) {
    const c = at.c, bb = at.bb;
    const pts = [c];
    // The high point of a ridge or a mountain's outline (up to ~6 km), on a 5 x 5 grid over it.
    if (bb && bb[1] - bb[0] < 0.06 && bb[3] - bb[2] < 0.09) for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) pts.push([bb[0] + ((bb[1] - bb[0]) * i) / 4, bb[2] + ((bb[3] - bb[2]) * j) / 4]);
    const e = await Promise.all(pts.map((p) => window.tfSki.trip.heightAt(p[0], p[1]).catch(() => null)));
    let best = 0;
    e.forEach((v, i) => { if (v != null && (e[best] == null || v > e[best])) best = i; });
    return { p: pts[best], e: e[best] };
  }
  async function askSpot(p, at, out, stale, others) {
    const S = window.tfSki && window.tfSki.trip;
    if (!S || !S.planSet || !S.heightAt) return false;
    out.innerHTML = `<p class="ask-wait">No tour mapped on ${esc(at.name)}: finding the closest road to it…</p>`;
    // The map there now, with the place's pin, behind the answer.
    if (window.tfPlaceSearch && window.tfPlaceSearch.go) { try { window.tfPlaceSearch.go({ name: at.name, lat: at.c[0], lon: at.c[1], bb: at.bb }, { sheet: false }); } catch (e) { /* the answer still shows */ } }
    const later = p.date && p.date !== localDay() ? p.date : "";
    const top = await spotTop(at);
    if (stale()) return true;
    const st = await carStart(top.p, later, 15).catch(() => null);
    if (stale()) return true;
    const hd = dlg.querySelector(".ask-head .ask-said"), ch = dlg.querySelector(".ask-head .ask-chips");
    if (hd) hd.textContent = `A tour to ${at.name}`;
    if (ch) ch.innerHTML = `<li>🗺 Plan a tour</li><li>📍 ${esc(at.name)}</li>${later ? `<li>📅 ${esc(dayName(later))}</li>` : ""}`;
    const ht = top.e != null ? `about ${Math.round(top.e).toLocaleString("en-CA")} m high` : "";
    const far = st ? kmTo(st.p, top.p) : 0;
    // Two ways (alex 2026-11-11: "you can give 2 option a shorter way and the longer"): from the closest road, and
    // the less exposed way in from the plowed road that gives it (ski-route.js fromRoad, the This spot card's Safest
    // way here: it picks the road too, within 9 km). Which is shorter is only known once both are worked out (Microwave
    // Ridge: 19.7 km from Pemberton Portage Road, 15.8 km from the road picked), so neither is named shorter here.
    const two = !!(st && S.twoWays), one = !two && !!S.safeTo;
    // alex 2026-11-11: "could be nice to see both option on the map and let the user chose directly on the map".
    out.innerHTML = `<p class="ask-note">No ski tour is mapped on ${esc(at.name)} in the app yet.</p>
      ${st ? `<ol class="ask-plan"><li><b>Start</b> at ${esc(st.name)} <small>${esc(st.what)}</small> <small>${fmtKm(far)} from the top in a straight line</small></li>
        <li><b>Finish</b> <span>at the top of ${esc(at.name)}</span>${ht ? ` <small>${ht}</small>` : ""}</li></ol>` : ""}
      ${two ? `<button type="button" class="ask-act" data-two>🗺 Show both ways on the map</button>
        <p class="ask-note">Two less exposed ways are worked out: from the closest road, ${esc(st.name)}, and from the paved road or parking lot within 9 km that gives a less exposed way in. Both are drawn on the map: tap the one you want.</p>`
        : one ? `<button type="button" class="ask-act" data-from-road>🛡 Find a less exposed way in</button>` : ""}
      ${two || one ? `<p class="ask-note">The ways weigh today's avalanche danger, slope angle and which way slopes face. Your tour is kept in Saved. No route is avalanche-safe: check the forecast and decide in the field.</p>`
        : `<p class="ask-note ask-warn">No drivable road is mapped within 15 km of ${esc(at.name)}. The map is there now: tap it where you start, then ✎ Edit my tour adds the rest.</p>`}
      ${others ? `<button type="button" class="ask-more" data-others>Show the ${others} ski tours nearby instead</button>` : ""}`;
    const tb = out.querySelector("[data-two]");
    if (tb) tb.addEventListener("click", () => { logUse("pick", "Ask spot two ways"); close(); S.twoWays(top.p, st.p, st.name, at.name); });
    const fr = out.querySelector("[data-from-road]");
    if (fr) fr.addEventListener("click", () => { logUse("pick", "Ask spot from road"); close(); S.safeTo(top.p[0], top.p[1]); });
    return true;
  }

  const ANSWER = {
    // MTB: the trails within reach, read for the day asked.
    async mtb(p, at, out, stale) {
      const T = window.tfToday;
      if (!T || !window.tfZoneTrails) { out.innerHTML = `<p class="ask-note">The trail lists aren't loaded yet. Try again in a moment.</p>`; return; }
      const R = p.km_away || (at.area ? 12 : at.you ? 40 : 25);
      const zs = await T.zonesNear(at.c, R);
      if (stale()) return;
      if (!zs.length) { out.innerHTML = `<p class="ask-note">No trails within ${R} km of ${esc(nearName(at))}.</p>`; return; }
      out.innerHTML = `<p class="ask-wait">Reading the trails and the loam…</p>`;
      const [lists, areasAll, born] = await Promise.all([Promise.all(zs.map((z) => window.tfZoneTrails(z.id).catch(() => []))), ridingAreas(), T.firstMappedIn(zs).catch(() => null)]);
      if (stale()) return;
      let trails = lists.flat().filter((t) => t.c && kmTo(t.c, at.c) <= R).map((t) => ({ ...t, km: kmTo(t.c, at.c) }));
      const areas = areasAll.filter((a) => zs.some((z) => z.id === a.zone) && kmTo(a.c, at.c) <= R + 5).map((a) => ({ ...a, km: kmTo(a.c, at.c), trails: [] }));
      trails.forEach((t) => { let best = null, d = 10; areas.forEach((a) => { const k = kmTo(t.c, a.c); if (k < d) { d = k; best = a; } }); t.area = best; if (best) best.trails.push(t); });
      // The loam that day, the same reading as everywhere in the app (snow on the ground is never prime).
      // The loam waits 8 s at most; then the trails show without it (Fable MTB review 2026-12-04, live pass: "easy loop
      // under 10 km at lost lake" stayed on "Reading the trails and the loam…" over 45 s).
      // A trail closed now (mapped, RMOW winter, park reports) is left out of the answer (MTB bug hunt 2026-12-15, H1).
      const CN = window.tfClosures && window.tfClosures.closedNow;
      const shutP = CN ? Promise.all(trails.map((t) => CN(t, 600).catch(() => null))) : Promise.resolve([]);
      let slow = false;
      const day = p.date, read = window.tfLoamDay ? await Promise.race([window.tfLoamDay(trails.map((t) => t.c), day).catch(() => null),
        new Promise((ok) => setTimeout(() => { slow = true; ok(null); }, 8000))]) : null;
      if (stale()) return;
      const fdays = read ? Math.max(0, ...read.map((x) => x.days)) : 0, far = !slow && day > addDays(localDay(), fdays);
      const shut = await shutP;
      if (stale()) return;
      trails.forEach((t, i) => { const x = read && read[i]; t.v = x ? x.v : null; t.snow = x && x.snow >= (window.tfSnowCm || 5); t.frozen = !!(x && x.frozen); t.prime = isPrime(t.v) && !t.snow && !t.frozen; t.shut = !!shut[i]; });
      trails = trails.filter((t) => !t.shut);
      areas.forEach((a) => { a.trails = a.trails.filter((t) => !t.shut); });
      const newSince = Date.now() - 183 * 864e5;
      trails.forEach((t) => { const ts = born ? t.ids.map((id) => born.get(id)).filter(Boolean) : []; t.isNew = ts.length === t.ids.length && ts.length > 0 && Math.min(...ts) >= newSince; });
      const ridden = T.ridden();
      const dn = dayName(day), loamWord = (t) => (t.snow ? "Snow likely (estimate)" : t.frozen ? "Ground likely frozen" : t.v == null ? "Loam not known" : `${loamLv(t.v)[1]} · Loam ${t.v}`);
      // The source and the time of the reading (rule 9; MTB bug hunt pass 5, 2026-12-18, C9: the source had no time). A
      // reading from the ready-made file says when it was taken (tfLoamAsOf, as Where to ride today: the oldest one
      // here); the others were read from Open-Meteo in the last hour. Nothing is fetched for this.
      const asOfs = read && window.tfLoamAsOf ? window.tfLoamAsOf(trails.map((t) => t.c)).filter(Boolean) : [];
      const loamAt = !read || !read.some((x) => x && x.v != null) ? "" : asOfs.length && window.tfAsOf ? `, as of ${esc(window.tfAsOf(Math.min(...asOfs)))}` : ", read in the last hour";
      const LOAM_SRC = `<p class="ask-note">Loam is an estimate from Open-Meteo soil moisture${loamAt}: the ground can differ.</p>`;
      const farNote = (far && p.loam ? `<p class="ask-note ask-warn">The loam forecast only goes ${fdays} day${fdays === 1 ? "" : "s"} ahead: ${esc(dn)} isn't known yet.</p>` : "")
        + (slow ? `<p class="ask-note ask-warn">The loam didn't load in time, so it isn't included. Ask again in a minute to include it.</p>` : "");
      const lvOk = (t) => !p.levels.length || p.levels.includes(t.lvl) || (p.levels.includes("dbl") && t.lvl === "pro");

      if (p.what === "areas" || p.what === "loop") {
        // Riding areas, best first: the most trails in prime loam that day (when asked, or always for "where to ride"), then nearest.
        const scored = areas.filter((a) => a.trails.length >= 2).map((a) => {
          const rd = a.trails.filter((t) => t.v != null), pr = rd.filter((t) => t.prime);
          return { a, pr: pr.length, rd: rd.length, share: rd.length ? (pr.length / rd.length) * Math.min(1, rd.length / 5) : 0, park: /\bbike ?park\b/i.test(a.name) };
        });
        const byLoam = p.loam || p.what === "areas";
        scored.sort((x, y) => (x.park - y.park) || (byLoam ? (y.share > 0) - (x.share > 0) || y.share - x.share : 0) || x.a.km - y.a.km);
        if (!scored.length) { out.innerHTML = `${farNote}<p class="ask-note">No riding areas within ${R} km of ${esc(nearName(at))}.</p>`; return; }
        const areaLine = (s) => s.rd ? (s.pr ? `${s.pr} of ${s.rd} trails likely in prime loam ${esc(dn)}` : `No trail likely in prime loam ${esc(dn)}`) : `Loam ${esc(dn)} not known`;
        if (p.what === "areas") {
          const rows = scored.slice(0, 8).map((s) => ({ title: esc(s.a.name), sub: `${loamDot(s.pr ? 50 : null)}${areaLine(s)} · ${fmtKm(s.a.km)} away · ${s.a.trails.length} trails`,
            go: () => { map.flyTo(s.a.c, 13); if (window.tfSnapTo) window.tfSnapTo("peek"); } }));
          out.innerHTML = `${farNote}<h3>Riding areas ${at.you ? "near you" : "near " + esc(at.name || "the map")}</h3>${listHtml(rows)}<p class="ask-note">Tap one to go there. Where to ride today has each area's rider reports, closures and fires.</p>${LOAM_SRC}`;
          wire(out, rows);
          return;
        }
        // Loops (loops.js): from the parking lot nearest the trails, never bike park trails, at the length asked.
        if (!window.tfLoops) { out.innerHTML = `<p class="ask-note">Loops aren't available here.</p>`; return; }
        if (window.tfLoops.setWant && (p.hours || p.km)) window.tfLoops.setWant({ km: p.km || null, h: p.hours || null });
        const top = scored.filter((s) => !s.park).slice(0, 5);
        if (!top.length) { out.innerHTML = `<p class="ask-note">Only bike parks near ${esc(nearName(at))}: their trails are reached by the lifts, so no pedal loop.</p>`; return; }
        const lvlNote = p.levels.length ? `<p class="ask-note">Each area has an easy, a classic, a technical and a big loop: ${p.levels.includes("green") ? "the Easy loop is green and blue trails." : p.levels.includes("black") || p.levels.includes("dbl") ? "the Technical loop is black and double black trails." : "the Classic loop is blue and black trails."}</p>` : "";
        out.innerHTML = `${farNote}<h3>Loops ${p.loam ? `where the loam is best ${esc(dn)}` : "near " + esc(at.you ? "you" : at.name || "the map")}</h3>
          <div class="ask-areas">${top.map((s, i) => `<button type="button" data-a="${i}" aria-pressed="${i === 0}">${esc(s.a.name)}</button>`).join("")}</div>
          <p class="ask-note ask-aline"></p>${lvlNote}${LOAM_SRC}<div class="ask-loops"></div>`;
        const box = out.querySelector(".ask-loops"), line = out.querySelector(".ask-aline");
        const pick = (i) => {
          const s = top[i];
          out.querySelectorAll(".ask-areas button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.a === i)));
          line.innerHTML = `${loamDot(s.pr ? 50 : null)}${areaLine(s)} · ${fmtKm(s.a.km)} away`;
          const K = { green: ["easy"], blue: ["easy", "classic"], black: ["classic", "tech"], dbl: ["tech"], pro: ["tech"] };
          window.tfLoops.show(box, s.a, close, p.levels.length ? [...new Set(p.levels.flatMap((l) => K[l] || []))] : null);
        };
        out.querySelectorAll(".ask-areas button").forEach((b) => b.addEventListener("click", () => pick(+b.dataset.a)));
        pick(0);
        return;
      }

      // Trails
      let pool = trails.filter(lvOk);
      if (p.new_only) pool = pool.filter((t) => t.isNew);
      if (p.not_ridden) pool = pool.filter((t) => !ridden.has(T.nameKey(t.name)));
      const want = p.loam && !far && !slow;
      // Trails likely under snow, and lift-access bike park trails unless a bike park was asked for, go last (Fable MTB
      // review 2026-12-04: "best trail for a beginner in Whistler" led with snowy bike park trails in December).
      const parkAsked = /\bbike ?park|\blift/i.test(p.q || "");
      pool.sort((a, b) => (want ? b.prime - a.prime : 0) || (a.snow - b.snow) || (parkAsked ? 0 : !!a.lift - !!b.lift) || (b.isNew - a.isNew) || (b.off - a.off) || a.km - b.km);
      const rows = pool.slice(0, 10).map((t) => ({
        title: `${lvGlyph(t.lvl)}${esc(t.name)}${t.isNew ? `<span class="ask-new">New</span>` : ""}`,
        sub: `${loamDot(t.snow ? null : t.v)}${esc(loamWord(t))} ${esc(dn)}${t.area ? ` · ${esc(t.area.name)}` : ""}${t.lift ? " · lift access" : ""} · ${fmtKm(t.km)} away${ridden.has(T.nameKey(t.name)) ? " · ✓ ridden" : ""}`,
        go: () => window.tfShowFound({ type: "w", items: t.ids.map((id) => ({ id })), name: t.name, kind: t.kind, center: L.latLng(t.c[0], t.c[1]) }),
      }));
      const primeN = pool.filter((t) => t.prime).length;
      out.innerHTML = farNote + (rows.length ? `<h3>${pool.length} trail${pool.length === 1 ? "" : "s"}${want ? `, ${primeN} likely in prime loam ${esc(dn)}` : ""}</h3>${listHtml(rows)}
        ${want && !primeN ? `<p class="ask-note">None of them is in prime loam ${esc(dn)}: the nearest are first.</p>` : ""}${pool.length > rows.length ? `<p class="ask-note">The best ${rows.length} of ${pool.length}. Ask for a level, new trails or an area to narrow it down.</p>` : ""}${LOAM_SRC}`
        : `<p class="ask-note">No trail like that within ${R} km of ${esc(nearName(at))}.${p.new_only ? " Nothing new was mapped there in the last 6 months." : ""}</p>`);
      wire(out, rows);
    },

    // Skiing: routes and huts near the place with their risk light (winter.js), or the avalanche forecast there.
    async ski(p, at, out, stale) {
      const S = window.tfSki;
      if (!S || !S.near) { out.innerHTML = `<p class="ask-note">Skiing isn't loaded yet. Try again in a moment.</p>`; return; }
      // A tour typed as a plan ("start at the top of Showcase, ski DOA, finish in Lakeside Bowl"): made into Plan a tour.
      if ((p.plan || (p.what !== "huts" && p.what !== "avalanche" && planLike(p.q))) && (await askPlan(p, at, out, stale))) return;
      if (stale()) return;
      if (p.plan) {   // asked from Plan a tour: say what's missing, not a list of other tours
        out.innerHTML = `<p class="ask-note ask-warn">Couldn't find those names near ${esc(nearName(at))}.</p><p class="ask-note">Name a lift, run, bowl or line, like this:</p><div class="ask-ex">${PLAN_EX.map((x) => `<button type="button">${esc(x)}</button>`).join("")}</div><p class="ask-note">Or close this and tap the map where you start.</p>`;
        out.querySelectorAll(".ask-ex button").forEach((b) => b.addEventListener("click", () => open(b.textContent)));
        return;
      }
      const s = (p.q || "").toLowerCase() + " " + p.words.join(" ");
      const types = /nordic|cross[- ]country|classic|skate|xc\b/.test(s) ? ["nordic"] : /snowshoe/.test(s) ? ["snowshoe"] : /snowmobile|sled/.test(s) ? ["snowmobile"] : ["tour"];
      let R = p.km_away || at.R || 25;
      let near = await S.near(at.c, R, types);
      if (stale()) return;
      // A mountain or ridge named with no tour on it: a tour to it from the closest road (askSpot), not tours elsewhere.
      if (at.spot && !p.nearby && p.what === "tours" && types[0] === "tour" && !p.km_away) {
        const bb = at.bb, rad = Math.max(1.5, bb ? kmTo([bb[0], bb[2]], [bb[1], bb[3]]) / 2 : 0);
        if (!near.routes.some((r) => r.d <= rad * 1000)) {
          const all = near.routes.length || (await S.near(at.c, 50, types)).routes.length;
          if (stale()) return;
          if (await askSpot(p, at, out, stale, all)) {
            const ob = out.querySelector("[data-others]");
            if (ob) ob.addEventListener("click", () => { p.nearby = true; ANSWER.ski(p, at, out, stale); });
            return;
          }
        }
      }
      // Nothing that close: look further (up to 75 km) before saying there's nothing, and say how far it went.
      let wider = 0;
      if (!p.km_away && p.what !== "huts" && !near.routes.some((r) => r.name)) {
        for (const k of [50, 75]) { const n2 = await S.near(at.c, k, types); if (stale()) return; if (n2.routes.length) { wider = R; R = k; near = n2; break; } }
      }
      const go = (fn) => () => { if (window.tfSnapTo) window.tfSnapTo("half"); fn(); };
      if (p.what === "huts") {
        const rows = near.huts.slice(0, 10).map((h) => ({ title: `🛖 ${esc(h.name)}`, sub: `${esc(h.kind)} · ${fmtKm(h.d / 1000)} away`, go: go(() => S.showHut(h.lat, h.lon)) }));
        out.innerHTML = rows.length ? `<h3>Huts near ${esc(nearName(at))}</h3>${listHtml(rows)}` : `<p class="ask-note">No huts or cabins mapped within ${R} km of ${esc(nearName(at))}.</p>`;
        wire(out, rows);
        return;
      }
      // Terrain class wanted: Simple (1) for easy, Challenging (2), Complex (3).
      const max = p.levels.length ? Math.max(...p.levels.map((l) => ({ green: 1, blue: 2, black: 3, dbl: 3 }[l]))) : 0;
      // An easy tour leaves out the ones mapped as advanced or harder, whatever their terrain class.
      // One with no terrain estimate is not offered as Simple or Challenging (real questions 2027-01-02: "simple ski tour near
      // Niseko" led with a Mount Yotei route, Complex on its own card): counted below, with a button to see them all.
      // (Nordic and snowmobile trails never get a class, and with the estimates not loaded nothing is left out unsaid.)
      const byCls = ["tour", "snowshoe"].includes(types[0]), late = max && max < 3 && byCls && near.rated === false;
      // "backcountry gates at Niseko": the resort's own rule and its sources first, then only the tours through those gates
      // (data/ski-areas.json "gate", "tours"; real questions 2027-01-02: it gave all 43 tours around).
      const A = /\bgates?\b|barri[eè]re/.test(s) && types[0] === "tour" && window.tfSkiAreas && window.tfSkiAreas.gatesNear ? await window.tfSkiAreas.gatesNear(at.c, 15).catch(() => null) : null;
      if (stale()) return;
      const own = A ? near.routes.filter((r) => (A.tours || []).includes(r.id)) : [], base = own.length ? own : near.routes;
      let routes = base.filter((r) => (!max || (r.cls ? r.cls <= max : max === 3 || !byCls)) && !(max === 1 && /advanced|expert|extreme|freeride/.test(r.diff)));
      if (p.km) routes = routes.filter((r) => r.km <= p.km * 1.3);
      const gate = A ? `<div class="ask-gate"><p class="ask-note ask-warn" role="note">${esc(A.gate)}</p><p class="ask-note">Whether a gate is open today isn't in the app: the resort posts it.</p><button type="button" class="ask-act" data-gate>Access rules and sources: <span>${esc(A.name)}</span></button>${own.length ? `<p class="ask-note">Tours known to leave through these gates:</p>` : ""}</div>` : "";
      // The classics of the area first (data/ski-hand/ "hand:classic"; alex 2026-11-04: "kayoosh and joffre lake and
      // sholder is a classic in the duffys", missing under Steep Creek Forest Service Road and Chute 56).
      routes.sort((a, b) => (max ? (!a.cls) - (!b.cls) : 0) || (!a.classic) - (!b.classic) || a.d - b.d);
      // Many options (alex 2026-11-06: "We should have many option"): the first 12, the rest one tap away.
      const SHOW = 12;
      const rows = routes.map((r) => ({ title: (r.classic ? "★ " : "") + esc(r.name), sub: (r.classic ? "Classic · " : "") + `${r.pill ? r.pill + " · " : ""}${r.km >= 0.05 ? fmtKm(r.km) + " long · " : ""}${fmtKm(r.d / 1000)} away`,
        go: go(() => S.show(r.id, r.c)) }));
      const inJp = at.c[0] > 24 && at.c[0] < 46.5 && at.c[1] > 122 && at.c[1] < 146.5;
      const avy = p.what === "avalanche" ? `<button type="button" class="ask-act" data-avy>⚠ Open the avalanche forecast ${at.you ? "here" : "for " + esc(at.name)}</button>
        <p class="ask-note">${p.date !== localDay() && !inJp ? `The forecast has the next days too: look for ${esc(dayName(p.date))}. ` : ""}${inJp ? `${p.date !== localDay() ? "<span>The Japan Avalanche Network rates one day at a time: its bulletin names the day.</span> " : ""}<span>Each tour's card shows the Japan Avalanche Network's rating for its heights.</span>` : "The light on each tour follows the Avaluator chart: today's official avalanche rating with the tour's estimated terrain class."}</p>` : "";
      const word = { tour: "ski tours", nordic: "Nordic trails", snowshoe: "snowshoe routes", snowmobile: "snowmobile trails" }[types[0]];
      // Few left after "simple" or "easy" (the Duffey is nearly all Challenging and Complex terrain): say so, and offer them all.
      const allN = base.length, unk = max && max < 3 && byCls ? base.filter((r) => !r.cls).length : 0, fewNote = max && (rows.length < 3 || unk) && allN > rows.length
        ? late ? `<p class="ask-note">The terrain estimates didn't load, so tours without one aren't in this list. Try again in a moment.</p><button type="button" class="ask-more" data-all>Show all ${allN} ${word}</button>` : `${rows.length < 3 ? `<p class="ask-note">${rows.length ? `Only ${rows.length}` : "None"} of the ${allN} ${word} here ${rows.length > 1 ? "are" : "is"} mapped as ${["", "Simple", "Challenging or easier", "Complex or easier"][max]} terrain.</p>` : ""}${unk ? `<p class="ask-note">No terrain estimate for ${unk} of the ${allN} ${word} here: not in this list.</p>` : ""}<button type="button" class="ask-more" data-all>Show all ${allN} ${word}</button>` : "";
      out.innerHTML = gate + avy + (rows.length ? `<h3>${rows.length} ${rows.length === 1 ? word.replace(/s$/, "").replace(/s (trail|route)$/, " $1") : word} ${at.region ? "around " : "near "}${esc(nearName(at))}</h3>
        ${wider ? `<p class="ask-note">None within ${wider} km, so these go out to ${R} km.</p>` : ""}${listHtml(rows)}
        ${rows.length > SHOW ? `<button type="button" class="ask-more">Show all ${rows.length}</button>` : ""}
        ${fewNote}<p class="ask-note">Open maps can be wrong and no route is avalanche-safe: check the forecast before you go.</p>`
        : `${late && fewNote ? "" : `<p class="ask-note">No ${word} like that mapped within ${R} km of ${esc(nearName(at))}.</p>`}${fewNote}`);
      const gb = out.querySelector("[data-gate]");
      if (gb) gb.addEventListener("click", () => { close(); window.tfSkiAreas.open(A.id); });
      const allB = out.querySelector("[data-all]");
      if (allB) allB.addEventListener("click", () => { p.levels = []; p.km = 0; ANSWER.ski(p, at, out, stale); });
      wire(out, rows);
      const list = out.querySelector("ol.ask-list"), more = out.querySelector(".ask-more");
      if (list && more) {
        [...list.children].forEach((li, i) => { li.hidden = i >= SHOW; });
        more.addEventListener("click", () => { [...list.children].forEach((li) => { li.hidden = false; }); more.remove(); });
      }
      const ab = out.querySelector("[data-avy]");
      if (ab) ab.addEventListener("click", () => { close(); map.setView(at.c, 11); setTimeout(() => { const b = $("skNow"); if (b && !b.hidden) b.click(); }, 400); });
    },

    // Hunting: the spot card at the place (zone, what's open today, rules).
    async hunt(p, at, out, stale) {
      const H = window.tfHunt;
      if (!H) { out.innerHTML = `<p class="ask-note">Hunting isn't loaded yet. Try again in a moment.</p>`; return; }
      // The land first: "can I hunt in Banff" answered "No hunting zone found here" with "See the seasons here", and only
      // the card behind it said no hunting (339 real questions, 2027-01-01).
      // The animal and the day asked ("deer season near Canmore", "grouse tomorrow", "where can I hunt birds" all got the
      // same two lines; 339 real questions, 2027-01-01). Not an animal in the place's name (Moose Jaw, Goose Bay).
      const words = (t) => { const w = norm(t || ""), pl = norm(p.place || ""); return pl ? w.split(pl).join(" ") : w; };
      const asked = words(p.q), sp = words(p.species), want = HUNTED.find(([re]) => re.test(asked)) || (sp && !norm(p.place || "").includes(sp.trim()) ? HUNTED.find(([re]) => re.test(sp)) : null);
      const T = H.trip, ahead = Math.round((Date.parse(p.date + "T12:00") - Date.parse(localDay() + "T12:00")) / 864e5), day = dayName(p.date);
      const on = new Date(p.date + "T12:00"), dayOn = ahead <= 1 ? day : ahead < 7 ? `on ${on.toLocaleDateString("en-CA", { weekday: "long" })}` : `on ${on.toLocaleDateString("en-US", { month: "long", day: "numeric" })}`;
      // 1 second at most for what's slow to load: the answer shows with a note, and each part goes in when it arrives.
      const late = {}, got = { zone: late, lead: late, seas: late };
      const part = (k, q, no) => Promise.resolve(q).catch(() => no).then((v) => { got[k] = v; });
      const all = Promise.all([part("lead", H.leadAt ? H.leadAt(at.c[0], at.c[1]) : null, { failed: true }), part("zone", H.zoneAt ? H.zoneAt(at.c[0], at.c[1]) : "", ""),
        part("seas", T && T.seasonsOn ? T.seasonsOn(at.c[0], at.c[1], p.date, want && want[1]) : null, null)].map((q) => q.then(() => { if (shown && !stale()) show(); })));
      let shown = false;
      const show = () => {
        const x = got.lead, s = got.seas, zone = got.zone === late ? "" : got.zone, stop = x && x.head ? x : null, sure = x !== late && !(x && x.failed);
        // The dates of the zone: only once the outlines are read, and not where hunting is closed or by permission. In a town they
        // are the zone's around it, plain: nothing says "in season" under "Shooting is often banned here", as on the card.
        const li = (a) => { const r = stop ? a.dates : a.rows; return `<li><b>${esc(a.name)}</b> ${stop ? "" : `<span>${a.open ? `In season ${dayOn}` : a.open === false ? `Not in season ${dayOn}` : "Dates not read for that day"}</span>`}<small>${r.slice(0, 3).map((t) => `<span>${esc(t)}</span>`).join("<br>")}${r.length > 3 ? `<br><span>${r.length - 3} more on the card</span>` : ""}</small></li>`; };
        const dates = !sure || !s || s === late || (stop && (stop.rank > 1 || !want)) ? ""
          : `<p><b>${stop ? "Seasons in the zone around the town" : "Seasons in the zone"}</b> · <span>${esc(s.zone)}</span></p>${s.next ? "<p>Next season's dates aren't out yet</p>"
            : want ? (s.list.length ? `<ul class="ask-seasons">${s.list.slice(0, 8).map(li).join("")}</ul>` : "<p>No general season read for that animal in this zone. It may be a draw only (limited entry), closed, or not in the app's list: see the regulations.</p>")
            : `<p>${s.open.length ? `In season ${dayOn}: ${esc(s.open.join(", "))}` : `No general season ${dayOn}`}</p>`}
            ${want && s.list.some((a) => /†/.test((stop ? a.dates : a.rows).join(""))) ? `<p class="ask-note">† part of the zone only, or has a footnote in the regulations.</p>` : ""}
            <p class="ask-note"><span>Source:</span> <span>${esc(s.src)}</span>${s.upd ? ` · <span>${esc(s.upd)}</span>` : ""}</p>`;
        const html = `<h3>${esc(at.you ? "Where you are" : at.name || "This spot")}</h3>
          ${stop ? `<div data-lead="${stop.rank}"><p><b>${esc(stop.head)}</b></p><p><span>${esc(stop.kind)}</span>${stop.name ? ` · <span>${esc(stop.name)}</span>` : ""}</p>${stop.extra ? `<p>${esc(stop.extra)}</p>` : ""}<p>${esc(stop.rule)}</p>
            <p class="ask-note"><span>Source:</span> <span>${esc(stop.src)}</span>${stop.upd ? ` · <span>${esc(stop.upd)}</span>` : ""}</p></div>` : ""}
          ${dates ? dates : zone ? `<p>In <b>${esc(zone)}</b>.</p>` : stop || got.zone === late ? "" : "<p>No hunting zone found here.</p>"}
          ${x === late ? `<p class="ask-note">Checking the outlines of parks, towns and closures here…</p>` : x && x.failed ? `<p class="ask-note">The outlines of parks, towns and closures didn't load, so they aren't checked here.</p>` : ""}
          <button type="button" class="ask-act" data-go>${stop || !sure ? "See the rules here" : "🦌 See the seasons here"}</button>
          <p class="ask-note">${stop ? "The outline may be off by a few metres; the regulations and signs on site decide." : `The spot card lists the seasons open today, the land (parks, no-shooting areas), the season dates and the rules for the zone, from the province's regulations. Rules change: check the current regulations before you hunt.`}</p>`;
        if (html === shown) return;
        shown = html; out.innerHTML = html;
        out.querySelector("[data-go]").addEventListener("click", () => { close(); H.openAt(at.c[0], at.c[1]); if (window.tfSnapTo) window.tfSnapTo("half"); });
      };
      await Promise.race([all, new Promise((r) => setTimeout(r, 1000))]);
      if (!stale()) show();
    },

    // Fishing: stocked waters near the place (for the fish named), or the spot card.
    async fish(p, at, out, stale) {
      const F = window.tfFish;
      if (!F) { out.innerHTML = `<p class="ask-note">Fishing isn't loaded yet. Try again in a moment.</p>`; return; }
      const spotBtn = `<button type="button" class="ask-act" data-go>🎣 Open ${at.you ? "this spot" : esc(at.name)}: rules, conditions, what's there</button>`;
      const spot = () => { close(); F.show(at.c[0], at.c[1], at.you ? "" : at.name); if (window.tfSnapTo) window.tfSnapTo("half"); };
      if (p.what === "spot" || !F.stockedNear) { out.innerHTML = spotBtn; out.querySelector("[data-go]").addEventListener("click", spot); return; }
      const R = p.km_away || 30;
      let ws = await F.stockedNear(at.c[0], at.c[1], R);
      if (stale()) return;
      const sp = norm(p.species).replace(/s$/, "");
      if (sp) ws = ws.filter((w) => w.sp.some((x) => norm(x).includes(sp)));
      // Closed means closed: a water its rules close today isn't offered (2027-01-01).
      let left = 0;
      if (F.closedNow) {
        const all = ws; ws = [];
        for (let i = 0; i < Math.min(all.length, 36) && ws.length < 10; i += 12) {
          const some = all.slice(i, i + 12), shut = await Promise.all(some.map((w) => F.closedNow(w.n, w.c)));
          if (stale()) return;
          ws.push(...some.filter((w, j) => !shut[j])); left += shut.filter(Boolean).length;
        }
      }
      const when = (d) => (/^\d{4}-\d\d-\d\d$/.test(d || "") ? new Date(d + "T12:00").toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : d || "");
      const rows = ws.slice(0, 10).map((w) => ({ title: `💧 ${esc(w.n)}`, sub: `${esc(w.sp.slice(0, 3).join(", "))}${w.last ? ` · last stocked ${esc(when(w.last))}` : ""} · ${fmtKm(w.d)} away`,
        go: () => { F.show(w.c[0], w.c[1], w.n); if (window.tfSnapTo) window.tfSnapTo("half"); } }));
      out.innerHTML = (rows.length ? `<h3>Stocked waters${p.species ? ` with ${esc(p.species)}` : ""} near ${esc(nearName(at))}</h3>${listHtml(rows)}`
        : left ? `<p class="ask-note">The stocked waters nearest to this place are closed to fishing today by their rules.</p>`
        : `<p class="ask-note">No stocked waters${p.species ? ` with ${esc(p.species)}` : ""} within ${R} km of ${esc(nearName(at))} in the stocking reports.</p>`) + spotBtn
        + `<p class="ask-note">${left && rows.length ? "<span>Waters closed today by their rules are left out.</span> " : ""}<span>From the provinces' stocking reports. Check the rules for each water before you fish.</span></p>`;
      wire(out, rows);
      out.querySelector("[data-go]").addEventListener("click", spot);
    },

    // Hiking (Hiking review upgrade 6, alex 2026-12-01): the hikes the map has near the place, by the grade, the time or
    // length and what's along them (a waterfall, a lake, a view, a summit, a hut or campsite) the question names. The
    // grade is the park's own where it gives one, else the map's; the time is the hike card's simple rule, one way.
    async hike(p, at, out, stale) {
      const H = window.tfHike;
      if (!H || !H.near) { out.innerHTML = `<p class="ask-note">Hiking isn't loaded yet. Try again in a moment.</p>`; return; }
      map.setView(at.c, 13);
      const R = p.km_away || 15, t0 = Date.now();
      // Trails load around the map: wait for them (up to 12 s, then answer with what is there).
      await new Promise((ok) => { const tick = () => (stale() || (Date.now() - t0 > 1500 && !H.busy()) || Date.now() - t0 > 12000 ? ok() : setTimeout(tick, 300)); setTimeout(tick, 600); });
      if (stale()) return;
      const KIND = [["fall", /\bwaterfalls?\b|\bfalls\b/], ["view", /\bviews?\b|\bviewpoint|\blookout/], ["peak", /\bsummit|\bpeak\b|\bmountain top/], ["hut", /\bhut\b|\bcabin|\bshelter/], ["camp", /\bcamp/]];
      const s = (p.q || "").toLowerCase(), kinds = KIND.filter(([, re]) => re.test(s)).map(([k]) => k), lake = /\blakes?\b/.test(s);
      let hs = H.near(at.c, R, kinds.length > 0);
      const G = { green: 1, blue: 2, black: 3, dbl: 4 }, want = p.levels.map((l) => G[l]).filter(Boolean);
      if (want.length) hs = hs.filter((h) => want.includes(h.g));
      // A time or a length: one way within about a quarter of it (4 km/h, as the hike card).
      const target = p.km || (p.hours ? p.hours * 4 : 0), back = /\b(return|round[- ]?trip|there and back|out and back)\b/.test(s);
      if (target) hs = hs.filter((h) => { const k = h.shape === "loop" || !back ? h.km : h.km * 2; return k <= target * 1.25 && k >= target * 0.4; });
      if (kinds.length) hs = hs.filter((h) => kinds.every((k) => h.kinds.includes(k)));
      if (lake) hs = hs.filter((h) => /\blakes?\b|\blac\b/i.test(h.name));
      hs.sort((a, b) => (a.t || 0) - (b.t || 0) || a.d - b.d);   // real hikes before trails shared with bikes
      const SAY = { fall: "a waterfall", view: "a viewpoint", peak: "a summit", hut: "a hut", camp: "a campsite" };
      const rows = hs.slice(0, 10).map((h) => ({ title: esc(h.name), sub: [h.grade, `${fmtKm(h.km)} ${h.shape === "loop" ? "loop" : "of trail"}`, ...kinds.map((k) => SAY[k]), `${fmtKm(h.d)} away`].map(esc).join(" · "),
        go: () => { if (!H.open(h.id)) map.setView(h.c, 14); } }));
      const what = [want.length ? p.levels.slice().sort((a, b) => G[a] - G[b]).map((l) => ["easy", "moderate", "hard", "expert"][G[l] - 1]).join(" or ") : "", "hikes"].filter(Boolean).join(" ");
      out.innerHTML = rows.length ? `<h3>${esc(what[0].toUpperCase() + what.slice(1))} near ${esc(nearName(at))}</h3>${listHtml(rows)}`
        : `<p class="ask-note">No ${esc(what)}${kinds.length || lake ? " with that along the way" : ""} found within ${R} km of ${esc(nearName(at))} on the map. Try fewer words, or move the map and ask again.</p>`;
      out.innerHTML += `<p class="ask-note">From OpenStreetMap's trails, with the parks' own grades where they give one. A time asked for is read as about 4 km an hour, one way. Tap a hike for its climb and time.</p>`;
      wire(out, rows);
    },

    // Adventure moto: ADV routes near the place (data/moto-routes.json), or the spot card.
    async moto(p, at, out, stale) {
      // An ADV route named in the words ("i want to do the highline route", alex 2026-12-07): that route first, wherever
      // the map is, instead of reading the words as places to plan between.
      let j = p.plan ? null : await motoRoutes();
      if (stale()) return;
      // A town that shares a route's name ("Mackenzie", "Atlin") is the place asked about, unless the words say road or route.
      const flatAt = at && at.name && !at.you && !at.mid ? norm(at.name).replace(/\s+/g, "") : "";
      const named = (j ? motoNamed(p.q, j.routes || []) : []).filter((t) => !(flatAt && flatAt === motoKey(t) && !/\b(?:road|rd|fsr|highway|hwy|route|trail)\b/i.test(p.q || "")));
      // A ride typed in Plan a route (or "Squamish to Pemberton" in the search box): planned, not looked up. A named
      // route on the way ("Squamish to Pemberton via the Duffey Lake Road") still plans the ride.
      const rideWords = /\bvia\b|\bloop from\b|\bfrom \S.*\s(?:to|via)\s|\b(?:start|starting|leaving)\b/i.test(p.q || "");
      if ((!named.length || rideWords) && (p.plan || motoRide(p.q)) && (await askMotoPlan(p, at, out, stale))) return;
      if (stale()) return;
      if (p.headBack) p.headBack();   // not a ride after all: the usual heading
      const spot = () => { close(); map.setView(at.c, Math.max(map.getZoom(), 11)); map.fire("click", { latlng: L.latLng(at.c[0], at.c[1]) }); };
      if (p.what === "spot" && motoNights(p.q)) p.what = "routes";   // "3-day camping trip": a trip, not this spot's campsites
      if (p.what === "spot") {
        out.innerHTML = `<button type="button" class="ask-act" data-go>Open ${at.you ? "this spot" : esc(at.name)}: gas, camping, riding access</button>`;
        out.querySelector("[data-go]").addEventListener("click", spot);
        return;
      }
      if (!j) { j = await motoRoutes(); if (stale()) return; }
      const R = p.km_away || 200;
      let rs = ((j && j.routes) || []).filter((t) => t && t.n && t.start && !named.includes(t)).map((t) => ({ t, d: Math.min(kmTo(at.c, t.start), t.end ? kmTo(at.c, t.end) : 1e9) })).filter((x) => x.d <= R);
      if (p.km) rs = rs.filter((x) => (x.t.km || 0) <= p.km * 1.15);
      const s = (p.q || "").toLowerCase();
      const dirt = /\bdirt\b|\bgravel\b|\boff[- ]?road\b/.test(s), easy = p.levels.includes("green") || /\beasy\b/.test(s), hard = p.levels.some((l) => l === "black" || l === "dbl");
      if (easy) rs = rs.filter((x) => (x.t.grade || 2) <= 2);
      if (hard) rs = rs.filter((x) => (x.t.grade || 2) >= 3);
      if (dirt) rs = rs.filter((x) => (x.t.dirtPct || 0) >= 50);
      rs.sort((a, b) => a.d - b.d);
      // A trip of more than a day (alex 2026-11-17, Moto trip: "with the Ask search"): start one there, then add routes.
      const nights = motoNights(s);
      const startBtn = nights ? `<button type="button" class="ask-act" data-mtrip>Start a ${nights + 1}-day moto trip ${at.you ? "from where you are" : at.mid ? "from the middle of the map" : `from ${esc(at.name)}`}, ${esc(dayName(p.date))}</button>` : "";
      const row = ({ t, d }) => ({ title: esc(t.n), sub: `${fmtKm(t.km || 0)}${t.dirtPct != null ? ` · ${t.dirtPct}% dirt` : ""} · grade ${t.grade || 2}${t.season ? ` · ${esc(t.season)}` : ""} · starts ${fmtKm(d)} away`,
        go: async () => { if (window.tfLoadMoto) await window.tfLoadMoto().catch(() => {}); if (window.tfMoto && window.tfMoto.openTrip) window.tfMoto.openTrip(t.id); } });
      const nrows = named.map((t) => row({ t, d: Math.min(kmTo(at.c, t.start), t.end ? kmTo(at.c, t.end) : 1e9) }));
      const rows = rs.slice(0, named.length ? 5 : 10).map(row), all = nrows.concat(rows);
      const shift = (h) => h.replace(/data-i="(\d+)"/g, (_, i) => `data-i="${+i + nrows.length}"`);
      out.innerHTML = startBtn + (nrows.length ? `<h3>${nrows.length === 1 ? "The ADV route you named" : "ADV routes with that name"}</h3>${listHtml(nrows)}` : "")
        + (rows.length ? `<h3>${nrows.length ? "Other ADV routes" : "ADV routes"} near ${esc(nearName(at))}</h3>${shift(listHtml(rows))}` : nrows.length ? "" : `<p class="ask-note">No ADV route like that within ${R} km of ${esc(nearName(at))}${nights ? ": plan your own routes in the trip" : ""}.</p>`)
        + (all.length ? `<p class="ask-note">Grade 1 is paved, 5 is the roughest. Tap one for its gas stops, camps and Plan it for my bike${nights ? ", and + Add to moto trip" : ""}.</p>` : "");
      wire(out, all);
      const sb = out.querySelector("[data-mtrip]");
      if (sb) sb.addEventListener("click", async () => {
        if (window.tfLoadMoto) await window.tfLoadMoto().catch(() => {});
        let n = 0; while (!window.tfMotoTrip && n++ < 40) await new Promise((ok) => setTimeout(ok, 250));
        if (!window.tfMotoTrip) return;
        window.tfMotoTrip.startNear({ ll: at.c, name: at.you ? "Where you are" : at.mid ? "" : at.name, date: p.date, nights });
        if (rows.length) { sb.disabled = true; sb.textContent = "Trip started. Tap a route below, then + Add to moto trip."; } else close();
      });
    },
  };

  // The ADV route list, fetched once.
  let motoJ = null;
  const motoRoutes = () => motoJ || (motoJ = fetch("data/moto-routes.json").then((r) => r.json()).catch(() => { motoJ = null; return null; }));
  // ADV routes whose own name is in the words: "the highline route" finds "High Line Road (D'Arcy to Seton Portage)".
  // The name before its brackets, without a last "Road", "FSR" or "Highway", spaces taken out on both sides; at least
  // 5 letters, and not when it is only the place asked about ("routes near Zeballos").
  const MOTO_TAIL = /\s+(?:road|rd|fsr|forest service road|highway|hwy|backroad|mainlines?)$/;
  const motoKey = (t) => norm(t.n.replace(/\(.*$/, "")).replace(MOTO_TAIL, "").replace(/\s+/g, "");
  function motoNamed(q, routes) {
    const flat = norm(q).replace(/\s+/g, "");
    if (flat.length < 5) return [];
    const near = (norm(q).match(/\b(?:near|around|close to|from|in)\s+(.+)$/) || [])[1] || "";
    return routes.filter((t) => {
      if (!t || !t.n || !t.start) return false;
      const k = motoKey(t);
      return k.length >= 5 && flat.includes(k) && !(near && near.replace(/\s+/g, "").startsWith(k));
    }).slice(0, 3);
  }

  // ---------- Adventure moto: a ride typed in Plan a route ----------
  // alex 2026-11-17: "one you click on plan a route i want to see the same ask box as skiing so the user can tell the
  // app what ride they want to do". The words are cut into the start, the places on the way and the finish, plus a
  // loop, a length and the style (dirt, mix, paved); each place is found with the place search, near the one before.
  // Plan a route (moto.js tfMoto.trip.planAsk) then plans it for the rider's bike, the same as tapped points.
  const MOTO_PLAN_EX = ["Squamish to Pemberton, mostly dirt", "200 km dirt loop from Kamloops", "Whistler to Lillooet and back, paved"];
  const MOTO_STOP = new Set(["the", "a", "an", "at", "in", "on", "of", "to", "it", "there", "some", "and", "with", "along", "road", "roads", "way", "i", "we", "me", "us", "go", "ride", "for"]);
  // A ride typed in Moto's own search box goes to Ask as a ride too: "Squamish to Pemberton", "loop from Kamloops".
  function motoRide(q) {
    q = String(q || "");
    if (motoNights(q)) return false;
    return /\b(?:start|starting|leaving)\b.*\b(?:to|through|via|finish\w*)\b|\bloop from\b|\bfrom \S.*\s(?:to|via)\s|\bvia\b/i.test(q) || (!/\bnear\b|\bwhere\b|\bgas\b|\bcamp/i.test(q) && /^\s*[a-zà-ÿ'.-]+(?: [a-zà-ÿ'.-]+){0,3} to [a-zà-ÿ]/i.test(q));
  }
  function motoSteps(q) {
    let s = " " + String(q || "").toLowerCase().replace(/[’']/g, "'").replace(/[,;.!?]+/g, " , ") + " ";
    const o = { loop: false, style: "", start: "", vias: [], end: "", here: false };
    const dirt = /\b(?:dirt|gravel|off[- ]?road|forest (?:service )?roads?|fsrs?|logging roads?|unpaved)\b/.test(s), paved = /\b(?:paved|pavement|asphalt|tarmac|twisties|twisty)\b/.test(s);
    o.style = /\bmix(?:ed)?\b|\bsome dirt\b|\ba (?:bit|little) of dirt\b/.test(s) || (dirt && paved) ? "mix" : dirt ? "dirt" : paved ? "paved" : "";
    if (/\bloop\b|\bround[- ]?trip\b|\bout and back\b/.test(s)) o.loop = true;
    // The style, the length and the day aren't places.
    s = s.replace(/\s(?:(?:on|by|using|with|mostly|all|lots of|only|some|a bit of|a little of|more|most)\s+)*(?:dirt|gravel|off[- ]?road|forest (?:service )?roads?|fsrs?|logging roads?|unpaved|paved|pavement|asphalt|tarmac|twisties|twisty|mix(?:ed)?|back ?roads|back ?country)(?:\s+(?:roads?|first|only|as possible|please))*(?=\s)/g, " ");
    s = s.replace(/\s(?:(?:about|around|under|over|less than|max|up to|of|a|an|roughly|maybe)\s+)*\d+(?:[.,]\d+)?\s*-?\s*(?:km|kms|kilomet\w*|h|hr|hrs|hours?|min\w*)(?:\s+(?:long|ride|loop))?(?=\s)/g, " ");
    s = s.replace(/\s(?:today|tomorrow|tonight|this (?:morning|afternoon|weekend)|(?:on |next |this )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|the day after tomorrow|half[- ]day|full[- ]day|all[- ]day)(?=\s)/g, " ");
    if (/\sfrom (?:here|where i am|me|my location|my place|home)\s/.test(s) || /\s(?:start|starting|leave|leaving) (?:here|from here|where i am)\s/.test(s)) { o.here = true; s = s.replace(/\s(?:from|start(?:ing)?|leav(?:e|ing))(?: from)? (?:here|where i am|me|my location|my place|home)(?=\s)/g, " "); }
    // Back where you started: a loop. "back to Whistler" is a finish (the same place as the start makes it a loop).
    s = s.replace(/\s(?:and |then )?(?:come |coming |ride |riding |go |going |head |heading )?(?:back|return(?:ing)?)(?: to (?:the )?(?:start|where (?:i|we) started|home))?(?!\s*(?:to|country|roads?)\b)(?=\s)/g, () => { o.loop = true; return " "; });
    s = s.replace(/\s(?:and |then )?(?:come |coming |ride |riding |go |going |head |heading )?(?:back|return(?:ing)?) to(?=\s)/g, " |E ");
    s = s.replace(/\s(?:i|we)(?:'d| would)? (?:like|want|wanna|need) to(?=\s)|\s(?:plan|make|find|give)(?: me| us)?(?=\s)|\s(?:please|can you|could you)(?=\s)|\s(?:on|for|with) (?:my|our) (?:bike|bikes|moto\w*|\w+ \d+|ktm|bmw|gs)(?=\s)|\s(?:ride|riding|route|trip|day|moto(?:rcycle)?|adv|loop|round[- ]?trip|out and back|my|our)(?=\s)/g, " ");
    // A cut before each step word, and at "and" / "then" / commas.
    s = s.replace(/\s(?:starting|start|begin(?:ning)?|leav(?:e|ing))(?: (?:at|in|from))?(?=\s)/g, " |S ").replace(/\sfrom(?=\s)/g, " |S ")
      .replace(/\s(?:finish(?:ing)?|end(?:ing)?(?: up)?|sleep(?:ing)?|stop(?:ping)? for the night)(?: (?:at|in))?(?=\s)/g, " |E ")
      .replace(/\s(?:to|towards?|into|up to)(?=\s)/g, " |E ")
      .replace(/\s(?:via|through|thru|by way of|passing(?: by| through)?|over|along|stop(?:ping)? (?:at|in)|on)(?=\s)/g, " |V ")
      .replace(/\s(?:and then|then|and|,)(?=\s)/g, " | ");
    for (const c of s.split("|").map((x) => x.trim()).filter(Boolean)) {
      let kind = "", n = c;
      const m = c.match(/^([SEV])\s+/);
      if (m) { kind = m[1]; n = c.slice(m[0].length); } else if (/^[SEV]$/.test(c)) continue;
      for (let k = 0; k < 3; k++) n = n.replace(/^(?:the|at|in|on|of|to|go|a|an)\s+/, "");
      n = n.replace(/\s+(?:and|then|please|the)$/, "").trim();
      if (!n || n.length < 2 || n.split(/\s+/).every((w) => MOTO_STOP.has(w))) continue;
      if (/^(?:here|me|where i am|my location)$/.test(n)) { if (kind === "S" || (!kind && !o.start)) o.here = true; continue; }
      if (kind === "S") { if (o.start) o.vias.unshift(o.start); o.start = n; }
      else if (kind === "E") { if (o.end) o.vias.push(o.end); o.end = n; }
      else if (kind === "V") o.vias.push(n);
      else if (!o.start && !o.end && !o.vias.length && !o.here) o.start = n;
      else if (o.end) { o.vias.push(o.end); o.end = n; }
      else o.vias.push(n);
    }
    return o;
  }
  // A place by its name, in Canada first, nearest the place before it.
  async function motoGeo(name, near) {
    const ps = window.tfPlaceSearch;
    if (!ps) return null;
    const hits = await Promise.race([ps.search(name).catch(() => null), new Promise((r) => setTimeout(() => r(null), 9000))]);
    if (!hits || !hits.length) return null;
    // The name as typed first, then a town over a river or a lake of that name ("Lillooet" is the town, not the
    // Lillooet River), then the nearest.
    const n = norm(name), rank = (x) => (norm(x.name) === n ? 0 : norm(x.name).includes(n) ? 2 : 4) + (/^(Town|Village|Hamlet|Place|Neighbourhood)$/.test(x.kind || "") ? 0 : 1);
    // Only a place whose name reads like the words typed: the search service is loose with letters, and "asdfgh"
    // once answered "A ride from Ardagh" (ADV review C5, 2026-12-08). A slip of one letter in four still passes.
    const lev = (a, b) => { let r = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const t = [i]; for (let j = 1; j <= b.length; j++) t[j] = Math.min(r[j] + 1, t[j - 1] + 1, r[j - 1] + (a[i - 1] !== b[j - 1])); r = t; } return r[b.length]; };
    const ws = n.split(" ").filter((w) => w.length >= 3);
    // A short form: the same first letter and its letters in order ("hwy" in "highway", "mtn" in "mountain").
    const sub = (w, v) => { if (w.length > 5 || w[0] !== v[0]) return false; let i = 0; for (const c of v) if (c === w[i]) i++; return i === w.length; };
    const like = (x) => { const vs = norm(x.name).split(" "); return !ws.length || ws.some((w) => vs.some((v) => v.length >= 2 && (v.startsWith(w) || w.startsWith(v) && v.length >= 3 || lev(w, v) <= Math.max(1, w.length >> 2) || sub(w, v)))); };
    const liked = hits.filter(like);
    if (!liked.length) return null;
    const pool = liked.filter((x) => x.ca).length ? liked.filter((x) => x.ca) : liked;
    const ok = pool.filter((x) => kmTo(near, [x.lat, x.lon]) < 600);
    const h = ok.sort((a, b) => rank(a) - rank(b) || kmTo(near, [a.lat, a.lon]) - kmTo(near, [b.lat, b.lon]))[0] || pool[0];
    return { ll: [h.lat, h.lon], name: h.name };
  }
  async function askMotoPlan(p, at, out, stale) {
    const M = window.tfMoto && window.tfMoto.trip;
    if (!M || !M.planAsk) return false;
    const st = motoSteps(p.q || ""), now = M.planNow(), style = st.style || now.style;
    const names = [st.start, ...st.vias, st.end].filter(Boolean);
    if (!names.length && !st.loop && !p.km && !p.hours) return false;
    out.innerHTML = `<p class="ask-wait">${names.length ? `Finding ${esc(names.join(", "))}…` : "Reading your ride…"}</p>`;
    let start = null;
    if (st.here) { const y = at.you ? at : await youOr(); if (stale()) return true; if (y.you) start = { ll: y.c, name: "Where you are" }; }
    else if (st.start) start = at && at.name && !at.you && !at.mid && norm(at.name).includes(norm(st.start)) ? { ll: at.c, name: at.name } : await motoGeo(st.start, at.c);
    // No start in the words: the route's start already there (a moto trip plans from the end of the last day), or you.
    let ends = { vias: st.vias.slice(), end: st.end };
    if (!st.start && !st.here) {
      // Only a start placed (still planning, or a trip's next day): a whole route already planned is not this ride's
      // start, which is then you (ADV bug hunt G10, 2026-12-17).
      if (now.pts.length === 1) start = { ll: now.pts[0].ll, name: now.pts[0].name || "Your start" };
      else if (at.you) start = { ll: at.c, name: "Where you are" };
      // Only where you're going ("paved ride to Tofino"): the place named is the answer's spot, so the start is you
      // (ADV review 2026-12-08: it said "Say where you start" with the location dot on).
      else if (st.end || st.vias.length) { const y = await youOr(); if (stale()) return true; if (y.you) start = { ll: y.c, name: "Where you are" }; }
      // location off, a route already planned: its start, as before, rather than asking where you start
      if (!start && now.pts.length > 1) start = { ll: now.pts[0].ll, name: now.pts[0].name || "Your start" };
    } else if (st.start && !st.end && !st.vias.length && !st.loop && !p.km && !p.hours && now.pts.length === 1 && !st.here) {
      // Only a place, with a start already there: that's where you're going.
      ends = { vias: [], end: st.start };
      start = { ll: now.pts[0].ll, name: now.pts[0].name || "Your start" };
    }
    if (stale()) return true;
    const miss = [];
    if (st.start && !start && !st.here) miss.push(st.start);
    let prev = start ? start.ll : at.c;
    const vias = [];
    for (const v of ends.vias) { const g = await motoGeo(v, prev); if (stale()) return true; if (g) { vias.push(g); prev = g.ll; } else miss.push(v); }
    let end = null;
    if (ends.end) { end = await motoGeo(ends.end, prev); if (stale()) return true; if (!end) miss.push(ends.end); }
    if (!start) {
      out.innerHTML = `<p class="ask-note ask-warn">${miss.length ? `Couldn't find ${miss.map((x) => `“${esc(x)}”`).join(", ")} on the map. ` : ""}Say where you start, like “from Squamish”, or turn on your location (◎ on the map) and say “from here”.</p>`;
      return true;
    }
    let loop = st.loop;
    if (end && kmTo(end.ll, start.ll) < 3) { loop = true; end = null; }
    // A riding time is kept as a time: the loop is sized by the router's time, not by a guessed speed (alex 2026-11-30:
    // a 4 h loop came out at 12 h).
    const h = !p.km && p.hours ? p.hours : 0;
    let km = p.km || 0, guess = false;
    if (!end && !vias.length && (km || h)) loop = true;
    if (loop && !end && !vias.length && !km && !h) { km = 150; guess = true; }
    const pts = [start, ...vias, ...(end ? [end] : [])];
    const SL = { dirt: "Most dirt", mix: "Mix", paved: "Paved back roads" };
    const hd = dlg.querySelector(".ask-head .ask-said"), ch = dlg.querySelector(".ask-head .ask-chips");
    if (hd) hd.textContent = loop && pts.length === 1 ? `A loop from ${start.name}` : `A ride from ${start.name}${vias.map((v) => `, via ${v.name}`).join("")}${end ? ` to ${end.name}` : ""}${loop ? ", and back" : ""}`;
    if (ch) ch.innerHTML = `<li>Plan a route</li><li>${esc(SL[style] || "Most dirt")}</li>${loop ? "<li>Loop</li>" : ""}${loop && pts.length === 1 ? h ? `<li>About ${esc(hrs(h))}</li>` : km ? `<li>About ${km} km</li>` : "" : ""}`;
    const rows = [`<li><b>Start</b> at ${esc(start.name)}</li>`, ...vias.map((v) => `<li><b>Through</b> ${esc(v.name)}</li>`)];
    if (end) rows.push(loop ? `<li><b>Out to</b> ${esc(end.name)}</li>` : `<li><b>Finish</b> at ${esc(end.name)}</li>`);
    if (loop && pts.length === 1) rows.push(`<li><b>A loop</b> of about ${h ? `${esc(hrs(h))} of riding (estimate)` : `${km} km`}${guess ? " (you didn't say how long: type it, like “250 km loop”)" : ""}. The app picks two points on the way to make it that long, checked with the route planner: gas stations${style === "dirt" ? ", campsites or BC rec sites" : ""}.</li>`);
    else if (loop) rows.push(`<li><b>Back</b> to ${esc(start.name)}</li>`);
    const one = pts.length === 1 && !loop;
    out.innerHTML = `<h3>Your ride</h3><ol class="ask-plan">${rows.join("")}</ol>
      ${miss.length ? `<p class="ask-note ask-warn">Couldn't find ${miss.map((x) => `“${esc(x)}”`).join(", ")} on the map: left out. Tap the map to add it once the route is drawn.</p>` : ""}
      <button type="button" class="ask-act" data-mplan>${one ? "Start here, then tap where you want to go" : "Plan this route on the map"}</button>
      <p class="ask-note">${esc(SL[style] || "Most dirt")}, for your bike, on OpenStreetMap roads (Valhalla). Its card shows the surfaces, closures and gas on the way. Roads and conditions change faster than any map.</p>`;
    out.querySelector("[data-mplan]").addEventListener("click", () => {
      logUse("pick", "Ask moto plan"); close();
      // km too, for a cached moto.js that only reads km (it ignores h; a new one sizes by h first).
      M.planAsk({ pts, style, loop, km: loop && pts.length === 1 ? km || Math.round(h * 40) : 0, h: loop && pts.length === 1 ? h : 0 });
    });
    return true;
  }

  // A Moto trip in the words: "3-day trip", "2 nights", "weekend trip", "multi-day": how many nights (0 = not a trip).
  const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  function motoNights(s) {
    s = String(s || "").toLowerCase();
    const m = s.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)[- ]?(days?|nights?)\b/), n = m ? +m[1] || NUM[m[1]] : 0;
    if (m && /night/.test(m[2])) return Math.min(10, Math.max(1, n));
    if (m && n > 1 && /\btrip|\btour|\bride|\badventure|\bloop|\broute/.test(s)) return Math.min(10, n - 1);
    if (/\bweekend\b/.test(s) && /\btrip\b/.test(s)) return 2;
    if (/\bovernight\b/.test(s)) return 1;   // one night, not the 2 of a plain "trip" (ADV bug hunt T12, 2026-12-11)
    if (/\bmulti[- ]?day\b|\bovernight\b|\b(moto|motorcycle|bike|adv|dirt) trip\b|\btrip\b/.test(s) && !/\bday trip\b/.test(s)) return 2;
    return 0;
  }
  // looks: whether words read like a question (the sport's search box hands those to Ask, winter.js and place-search.js
  // also when no place has that name).
  window.tfAsk = { html: (sp) => boxHtml(sp), open, parse: localParse, looks: (q) => asks(q || ""),
    motoNamed: (q) => motoRoutes().then((j) => motoNamed(q, (j && j.routes) || []).map((t) => t.id)) };
})();
