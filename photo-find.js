// "Which trail is this?": find a trail from a photo, a screenshot of a post or a short video.
// 1. A photo or video that kept the spot where it was taken (EXIF GPS in photos, the ISO 6709 location in a video's
//    moov box) is snapped to the MTB trails from the nightly all-trails lists around that spot.
// 2. Without a spot (screenshots, videos saved from online), the words in it are read on the device (Tesseract.js,
//    loaded only when needed, about 7 MB the first time) from the picture or a few frames of the video, together
//    with a caption the rider pastes. Trail names, hashtags and place names in those words are matched against the
//    nightly name lists (data/names-<zone>.json) and the likely trails are listed, best first.
// 3. Landmarks: big mountains, rock walls and lakes named in the words or described by the rider (data/landmarks.json)
//    list the trails that can actually see them (a line-of-sight check on the elevation tiles), nearest first.
// 4. AI (optional, Gemini): when the Supabase function (AI_FN) is set up (supabase/functions/which-trail), a small
//    copy of the picture goes to the AI, which says what it recognises (landmarks, trail names, places, terrain) and
//    where it thinks the camera stood. Once the list is up, the online check searches Google for the likely trails and
//    compares photos of them (from those pages and geotagged ones nearby) with the picture, then reorders the list.
//    Without it everything above still works.
// 5. "Is this the trail?": a Yes saves a small copy of the picture and what led to the match (supabase/trail-matches.sql),
//    quietly, and past matches with similar words lift that trail in later searches.
// 6. In the woods (alex, 2026-10-24: "every trail has its own little things and classic features"): a picture with no
//    spot, no name and no view to place it. The rider picks the area; its trails are ordered by what the picture shows
//    that the trail lists know about each one (wooden bridges, bare rock, a gravel road, how hard, jumps, the alpine),
//    and the online check compares the picture with riders' pictures of the best of them. That library
//    is filled by Yes answers and by trail pictures alex sends in chat (no in-app teaching: alex's rule, 2026-10-25).
(() => {
  "use strict";
  const F = window.tfFind, map = window.tfLeaflet;
  if (!F || !map || !window.L) return;
  const $ = (id) => document.getElementById(id);
  const esc = F.esc;

  const EXIFR = "vendor/exifr-lite-7.1.3.js";
  const TESS = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
  const TESS_OPTS = {
    workerPath: "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js",
    corePath: "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1",
    langPath: "https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int",
  };
  const NEAR_M = 400;         // trails this close to the photo spot are listed
  const ON_M = 60;            // this close: "taken on" the trail (phone GPS is good to a few tens of metres)
  const FAR_M = 3000;         // nothing within NEAR_M: the nearest trails up to this far
  const MAX_SIDE = 2400;      // pictures are shrunk to this many pixels on the long side before reading (phone memory)
  const VIDEO_FRAMES = 3;
  // Short clips only (alex, 2026-10-22): a big video is slow and heavy on a phone, and 3 frames of 5 seconds are enough.
  const VIDEO_MAX_S = 5, VIDEO_MAX_MB = 60;
  const AREA_M = 3000;        // a riding area named in the words: its trails within this of its centre
  const FRESH_MS = 5 * 60e3;  // a photo and a phone fix this new: "I took it here, just now" can use where the phone is
  const STRONG = 1.05;        // a match this good in the areas looked at first doesn't need the other regions
  // The Supabase function holding supabase/functions/which-trail (the dashboard deployed it as "smooth-worker").
const AI_FN = (window.tfPhotoTest && window.tfPhotoTest.fn) || "smooth-worker";   // the accuracy test can ask a test copy of it
const AI_WAIT = 45000;     // ms the AI may take before the search goes on without it
const CMP_WAIT = 80000;    // ms the online check (Google search + photos of the likely trails) may take; the list shows meanwhile
const CMP_FEW = 6, CMP_MAX = 8;   // riders' pictures compared in one online check: more than CMP_FEW go in two checks side by side (CMP_MAX: the function's limit)
const AI_SIDE = 1024;       // the copy sent to the AI and saved with a confirmed match
  const SEE_M = 12000;        // trails up to this far from a landmark are checked for a view of it
  // The accuracy test (scripts/photo-find-test.mjs) sets window.tfPhotoTest = { skip: [match ids] } before the page loads:
  // that confirmed match (the test's own photo) is left out of every lookup, and each finished search is put in .result.
  const TEST = window.tfPhotoTest && Array.isArray(window.tfPhotoTest.skip) ? window.tfPhotoTest : null;
  const skipIds = TEST ? TEST.skip.filter((n) => Number.isSafeInteger(n)) : [];
  // The test's note on the last skyline match (skylineSpot): kept outside TEST.diag, which each new look replaces.
  let skyDiag = null;
  const testDone = (rows) => { if (TEST) TEST.result = { rows: rows.map((r) => ({ name: r.name, zone: r.save ? r.save.zone : r.zone, conf: r.conf, s: Math.round(r.s * 100) / 100, why: r.meta })), ai: $("pfAi").textContent, cmp: $("pfCmp").textContent, diag: TEST.diag ? { ...TEST.diag, skyRead: !!(media && media.sky), sky: skyDiag } : null }; };
  const testEnd = (my) => { if (TEST && my === job) { testDone(shown); TEST.finished = Date.now(); } };
  const DEM = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;

  const css = document.createElement("style");
  css.textContent = `
.pf-limit { background: var(--warn-bg, #fff4e0); color: var(--warn-fg, #7a4a00); border-radius: 10px; padding: 10px 12px; font-size: .92rem; line-height: 1.4; }
.tsearch-row .photo-find-btn { padding-left: 10px; padding-right: 10px; display: inline-flex; align-items: center; }
.pf { position: fixed; inset: 0; z-index: 1001; background: rgba(0,0,0,.45); display: grid; place-items: center; padding: 16px; }
.pf[hidden] { display: none; }
.pf .card { background: var(--panel); color: var(--fg); max-width: 560px; width: 100%; max-height: 92%; overflow-y: auto; border-radius: 14px; padding: 18px 20px; box-sizing: border-box; box-shadow: var(--shadow); }
.pf h2 { font-family: var(--font-display); text-transform: uppercase; margin: 0 0 6px; font-size: 1.35rem; display: flex; align-items: center; gap: 8px; }
.pf h2 .pf-x { margin-left: auto; font: inherit; font-size: 1.1rem; line-height: 1; padding: 6px 10px; border-radius: 8px; border: 1px solid var(--line); background: transparent; color: var(--fg); cursor: pointer; }
.pf .pf-hint { color: var(--muted); font-size: .88rem; margin: 0 0 12px; }
.pf.has-file .pf-hint, .pf.has-file .pf-how { display: none; }
.pf .pf-how { color: var(--muted); font-size: .84rem; margin: 8px 0 4px; }
.pf .pf-how summary { cursor: pointer; }
.pf .pf-how p { margin: 6px 0 0; }
.pf .pf-drop { border: 2px dashed var(--line); border-radius: 12px; padding: 14px; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: center; text-align: center; }
.pf .pf-drop.over { border-color: var(--accent); background: var(--chip); }
.pf .pf-drop .pf-or { color: var(--muted); font-size: .82rem; flex-basis: 100%; }
.pf .pf-prev { display: flex; gap: 12px; align-items: center; margin-top: 12px; }
.pf .pf-prev[hidden] { display: none; }
.pf .pf-tw { position: relative; flex: none; }
.pf .pf-rm { position: absolute; top: -8px; right: -8px; width: 28px; height: 28px; border-radius: 50%; border: 1px solid var(--line); background: var(--panel); color: var(--fg); font: inherit; font-weight: 700; line-height: 1; cursor: pointer; box-shadow: var(--shadow-sm); }
.pf .pf-res.first li { opacity: .72; }
.pf .pf-res .pv { font-size: .78rem; margin-top: 3px; display: flex; gap: 10px; flex-wrap: wrap; }
.pf .pf-res .pv a { color: var(--accent); text-decoration: none; font-weight: 600; }
.pf .pf-ai { font-size: .85rem; margin: 10px 0 0; padding: 8px 10px; border-radius: 10px; background: var(--chip); }
.pf .pf-ai[hidden] { display: none; }
.pf .pf-ai .src { display: flex; flex-wrap: wrap; gap: 4px 10px; margin-top: 4px; font-size: .78rem; }
.pf .pf-ai .src a, .pf .pf-res .pw a { color: var(--accent); text-decoration: none; font-weight: 600; }
.pf .pf-ai iframe { display: block; width: 100%; height: 44px; border: 0; margin-top: 6px; }
.pf .pf-res .pw { display: flex; gap: 8px; align-items: center; font-size: .78rem; margin-top: 4px; }
.pf .pf-res .pw img { width: 72px; height: 44px; object-fit: cover; border-radius: 6px; flex: none; background: var(--line); }
.pf-ask { position: fixed; z-index: 1000; left: 50%; top: calc(12px + env(safe-area-inset-top)); transform: translateX(-50%); display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px;
  max-width: calc(100% - 24px); box-sizing: border-box; padding: 8px 12px; border-radius: 12px; background: var(--panel); color: var(--fg); border: 1px solid var(--line); box-shadow: var(--shadow); font-size: .9rem; }
.pf-ask[hidden] { display: none; }
.pf-ask .btn { padding: 6px 12px; }
.pf .pf-prev img, .pf .pf-prev video { width: 84px; height: 84px; object-fit: cover; border-radius: 10px; background: var(--chip); flex: none; }
.pf .pf-status { font-size: .9rem; }
.pf .pf-bar { height: 4px; border-radius: 2px; background: var(--line); margin-top: 6px; overflow: hidden; }
.pf .pf-bar span { display: block; height: 100%; width: 0; background: var(--accent); transition: width .2s; }
.pf .pf-bar[hidden] { display: none; }
.pf label.pf-l { display: block; font-weight: 700; font-size: .82rem; margin: 12px 0 4px; }
.pf label.pf-l small { font-weight: 400; color: var(--muted); }
.pf select, .pf textarea, .pf .pf-fix input { width: 100%; box-sizing: border-box; font: inherit; font-size: 16px; padding: 7px 9px; border-radius: 8px; border: 1px solid var(--line); background: var(--panel); color: var(--fg); }
.pf textarea { min-height: 60px; resize: vertical; }
.pf details { margin-top: 8px; font-size: .85rem; }
.pf details textarea { margin-top: 6px; font-size: 14px; }
.pf .pf-go { margin-top: 10px; display: flex; gap: 8px; flex-wrap: wrap; }
.pf .pf-res { list-style: none; margin: 12px 0 0; padding: 0; display: grid; gap: 6px; }
.pf .pf-res li { display: grid; grid-template-columns: 4px 1fr auto; gap: 10px; align-items: center; padding: 8px 10px 8px 8px; border: 1px solid var(--line); border-radius: 10px; cursor: pointer; }
.pf .pf-res li:hover, .pf .pf-res li:focus-visible { background: var(--chip); outline: none; }
.pf .pf-res li .bar { align-self: stretch; border-radius: 2px; background: var(--line); }
.pf .pf-res li.best .bar { background: var(--accent); }
.pf .pf-res .pn { font-weight: 600; overflow-wrap: anywhere; }
.pf .pf-res .pm { font-size: .8rem; color: var(--muted); }
.pf .pf-res .pc { font-size: .72rem; font-weight: 700; color: var(--muted); white-space: nowrap; }
.pf .pf-res li.best .pc { color: var(--accent); }
.pf .pf-note { font-size: .85rem; color: var(--muted); margin: 10px 0 0; }
.pf .pf-note:empty { display: none; }
.pf .pf-fix[hidden] { display: none; }
.pf .pf-fix .pf-res { margin-top: 6px; }
.pf .pf-fix .pf-ok { grid-template-columns: 1fr; cursor: default; }
.pf .pf-fix .pf-ok:hover { background: none; }
.pf .pf-fix .pf-ok .pf-go { margin-top: 6px; }
.pf .pf-here { display: flex; flex-wrap: wrap; gap: 6px 8px; align-items: center; margin-top: 6px; font-size: .82rem; color: var(--muted); }
.pf .pf-here .btn { padding: 5px 10px; font-size: .85rem; white-space: normal; text-align: left; }
.pf .pf-here [hidden], .pf .pf-areas[hidden] { display: none; }
.pf .pf-areas { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 10px 0 0; padding: 8px 10px; border-radius: 10px; background: var(--chip); font-size: .85rem; }
.pf .pf-areas span { flex-basis: 100%; }
.pf .pf-areas .btn { padding: 5px 10px; font-size: .85rem; }
.pf-pin { box-sizing: border-box; display: grid; place-items: center; font-size: 15px; border-radius: 8px; background: #e0262b; color: #fff; border: 2px solid #fff; box-shadow: 0 1px 4px rgba(0,0,0,.5); }
@media (max-width: 760px) { .pf { padding: 0; align-items: end; } .pf .card { max-height: 94%; border-radius: 14px 14px 0 0; padding-bottom: calc(18px + env(safe-area-inset-bottom)); }
  .pf.kb .card { max-height: 100%; padding-bottom: 12px; } }
`;
  document.head.append(css);

  const box = document.createElement("div");
  box.className = "pf"; box.id = "photoFind"; box.hidden = true;
  box.innerHTML = `<div class="card" role="dialog" aria-modal="true" aria-labelledby="pfTitle">
  <h2 id="pfTitle">📷 Which trail is this? <button type="button" class="pf-x" id="pfClose" aria-label="Close">✕</button></h2>
  <p class="pf-hint">A photo, a screenshot of a post or a video of up to ${VIDEO_MAX_S} seconds.</p>
  <div class="pf-drop" id="pfDrop">
    <button type="button" class="btn primary" id="pfPick">Choose a photo or short video</button>
    <button type="button" class="btn" id="pfPaste" hidden>📋 Paste a screenshot</button>
    <span class="pf-or">or drop one here${matchMedia("(pointer: fine)").matches ? ", or press Ctrl+V / ⌘V" : ""}</span>
    <input type="file" id="pfFile" accept="image/*,video/*" hidden>
  </div>
  <details class="pf-how"><summary>A copy goes to Google to place it · How it works</summary><p>With the spot where it was taken, you get that trail. Without it, the app reads the words in it (trail names, places, hashtags, labels from riding apps) and lists the likely trails. The words are read on your device; to place the picture, a copy goes to Google's AI (Gemini) and Google's image search, which may keep it. “Yes, that's it” saves a small copy for Trail Finder to learn from (never shown in the app).</p></details>
  <div class="pf-prev" id="pfPrev" hidden><span class="pf-tw"><span id="pfThumb"></span><button type="button" class="pf-rm" id="pfRemove" aria-label="Remove this picture to add another" title="Remove this picture" hidden>✕</button></span><div style="flex:1;min-width:0"><div class="pf-status" id="pfStatus" role="status"></div><div class="pf-bar" id="pfBar" hidden><span></span></div>
    <div class="pf-here"><button type="button" class="btn" id="pfHere" hidden>📍 I took it here, just now</button><span id="pfTip" hidden>No location in this photo. If it's yours, choose it again with its location: in the photo picker tap Options, turn on Location, then pick it. The spot can find the trail.</span></div></div></div>
  <ul class="pf-res" id="pfRes" role="list"></ul>
  <p class="pf-note" id="pfNote"></p>
  <div class="pf-areas" id="pfAreas" hidden></div>
  <div class="pf-fix" id="pfFix" hidden>
    <label class="pf-l" for="pfFixQ">Not in the list? Type the trail it is, and the app learns it <small>(saved like a “Yes”)</small></label>
    <input type="search" id="pfFixQ" placeholder="The trail's name, like Cream Puff" autocomplete="off" spellcheck="false" enterkeyhint="search">
    <ul class="pf-res" id="pfFixList" role="list"></ul>
  </div>
  <p class="pf-ai" id="pfAi" hidden></p>
  <div class="pf-ai" id="pfCmp" role="status" hidden></div>
  <label class="pf-l" for="pfArea">Where is it? <small>(optional, helps when the picture has no spot)</small></label>
  <select id="pfArea"></select>
  <label class="pf-l" for="pfCaption">What do you see? <small>(optional: describe it, or paste the post's caption)</small></label>
  <textarea id="pfCaption" placeholder="Like: big granite wall behind (the Chief?), rooty forest, lake below, slabs. Or a trail or place name you saw." spellcheck="false"></textarea>
  <details id="pfReadBox" hidden><summary>Words read from the picture</summary><textarea id="pfRead" spellcheck="false" aria-label="Words read from the picture (you can fix them)"></textarea></details>
  <div class="pf-go"><button type="button" class="btn" id="pfGo">Find the trail</button><button type="button" class="btn" id="pfWords" hidden>Read the words instead</button></div>
  </details>
</div>`;
  document.body.append(box);
  const ask = document.createElement("div");
  ask.className = "pf-ask"; ask.id = "pfAsk"; ask.hidden = true; ask.setAttribute("role", "status");
  document.body.append(ask);

  F.regions.forEach((r) => { if (!r.zones) r.zones = F.zones.filter((z) => r.ids.includes(z.id)); });
  $("pfArea").innerHTML = `<option value="">Anywhere (I don't know)</option>` + F.regions.map((r) => `<optgroup label="${esc(r.name)}"><option value="r:${r.id}">All of ${esc(r.name)}</option>` +
    r.zones.map((z) => `<option value="${z.id}">${esc(z.name)}</option>`).join("") + `</optgroup>`).join("");

  // ---------- open / close ----------
  let job = 0, file = null, gpsSpot = null, pin = null, thumbUrl = null;
  let lastText = "";        // the words the last search matched, saved with a confirmed match
  let media = null;          // { jpegs: [base64...] } small copies of the picture or frames, for the AI and for saving
  let ai = null, aiKey = "", aiOff = false, aiSlow = 0;   // the AI's answer for this picture; aiOff: the function isn't set up
  let cmp = null, cmpKey = "";                            // the online check's answer for this picture and list
  function open() {
    // Hidden from the public for now (PF_PUBLIC in index.html): only alex and friends, and the accuracy test, can open it.
    if (window.tfPhotoFindOn === false && !TEST) return;
    box.hidden = false;
    $("pfPaste").hidden = !(navigator.clipboard && navigator.clipboard.read);
    setTimeout(() => $("pfPick").focus(), 0);
  }
  function close() { box.hidden = true; fitKeyboard(); }
  window.tfPhotoFind = { open };
  $("photoFindBtn").addEventListener("click", open);
  $("pfClose").addEventListener("click", close);
  box.addEventListener("click", (e) => { if (e.target === box) close(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !box.hidden) { e.stopPropagation(); close(); } }, true);

  // The phone keyboard covers the bottom of the screen, and the page can't scroll up to show the box being typed in (the
  // app snaps the page back; the iPhone app doesn't scroll at all): while it's up, the window fits the part of the screen
  // above it, and that box scrolls into view inside the card (alex, 2026-10-24: "Can I see what I'm typing").
  const card = box.querySelector(".card");
  let typing = null;
  function fitKeyboard() {
    const vv = window.visualViewport;
    if (!vv) return;
    const up = !box.hidden && window.innerHeight - vv.height * vv.scale > 120;   // the keyboard, not the browser's bars
    box.classList.toggle("kb", up);
    box.style.top = up ? vv.offsetTop + "px" : "";
    box.style.height = up ? vv.height + "px" : "";
    box.style.bottom = up ? "auto" : "";
    if (!up || !typing || document.activeElement !== typing) return;
    const c = card.getBoundingClientRect(), r = typing.getBoundingClientRect();
    // Its bottom into view (or its top, when it's taller than the room left).
    if (r.bottom > c.bottom - 12) card.scrollTop += Math.min(r.bottom - c.bottom + 12, r.top - c.top - 12);
    else if (r.top < c.top + 12) card.scrollTop -= c.top + 12 - r.top;
  }
  if (window.visualViewport) { visualViewport.addEventListener("resize", fitKeyboard); visualViewport.addEventListener("scroll", fitKeyboard); }
  box.addEventListener("focusin", (e) => {
    if (!e.target.matches("textarea, select, input:not([type=file])")) return;
    typing = e.target;
    [50, 350, 700].forEach((ms) => setTimeout(fitKeyboard, ms));   // the keyboard slides up over about 300 ms
  });
  box.addEventListener("focusout", () => { typing = null; setTimeout(fitKeyboard, 350); });

  // ---------- getting the picture ----------
  $("pfPick").addEventListener("click", () => $("pfFile").click());
  $("pfFile").addEventListener("change", () => { const f = $("pfFile").files[0]; $("pfFile").value = ""; if (f) start(f); });
  const drop = $("pfDrop");
  ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, () => drop.classList.remove("over")));
  drop.addEventListener("drop", (e) => { e.preventDefault(); const f = [...(e.dataTransfer.files || [])].find(isMedia); if (f) start(f); });
  document.addEventListener("paste", (e) => {
    if (box.hidden) return;
    const f = [...((e.clipboardData && e.clipboardData.files) || [])].find(isMedia);
    if (f) { e.preventDefault(); start(f); }
  });
  $("pfPaste").addEventListener("click", async () => {
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith("image/"));
        if (type) { const b = await item.getType(type); start(new File([b], "pasted." + type.split("/")[1], { type })); return; }
      }
      say("There's no picture to paste. Take a screenshot (or copy a picture) first.");
    } catch { say("The browser didn't allow pasting. Use Choose a photo or short video instead."); }
  });
  const isMedia = (f) => /^(image|video)\//.test(f.type) || /\.(heic|heif|jpe?g|png|webp|mov|mp4|m4v)$/i.test(f.name || "");
  const isVideo = (f) => /^video\//.test(f.type) || /\.(mov|mp4|m4v)$/i.test(f.name || "");

  function say(msg, frac) {
    $("pfPrev").hidden = false;
    $("pfStatus").textContent = msg;
    $("pfBar").hidden = frac == null;
    if (frac != null) $("pfBar").firstElementChild.style.width = Math.round(Math.max(0, Math.min(1, frac)) * 100) + "%";
  }

  // ✕ on the picture: forget it (and what came from it) to add another one; the description and area stay.
  function reset() {
    job++;
    file = null; gpsSpot = null; media = null; ai = null; aiKey = ""; cmp = null; cmpKey = "";
    box.classList.remove("has-file");
    if (thumbUrl) { URL.revokeObjectURL(thumbUrl); thumbUrl = null; }
    if (pin) { pin.remove(); pin = null; }
    $("pfThumb").innerHTML = ""; $("pfRemove").hidden = true; $("pfPrev").hidden = true;
    $("pfRes").innerHTML = ""; $("pfNote").textContent = ""; $("pfAi").hidden = true; $("pfCmp").hidden = true; $("pfRead").value = ""; $("pfReadBox").hidden = true; $("pfWords").hidden = true;
    $("pfFix").hidden = true; $("pfFixQ").value = ""; $("pfFixList").innerHTML = ""; fixJob++;
    $("pfHere").hidden = true; $("pfHere").disabled = false; $("pfHere").textContent = "📍 I took it here, just now";
    $("pfTip").hidden = true; $("pfAreas").hidden = true; gpsYou = false; skyDiag = null;
    shown = [];
  }
  $("pfRemove").addEventListener("click", () => { reset(); $("pfPick").focus(); });

  async function start(f) {
    reset();
    file = f;
    box.classList.add("has-file");
    $("pfRemove").hidden = false;
    const my = job;
    if (thumbUrl) URL.revokeObjectURL(thumbUrl);
    thumbUrl = URL.createObjectURL(f);
    $("pfThumb").innerHTML = isVideo(f) ? `<video src="${thumbUrl}#t=0.5" muted playsinline preload="metadata"></video>` : `<img src="${thumbUrl}" alt="">`;
    if (isVideo(f)) {
      const long = f.size > VIDEO_MAX_MB * 1e6 ? "too big" : (await videoLength(thumbUrl)) > VIDEO_MAX_S + 0.5 ? "too long" : "";
      if (my !== job) return;
      if (long) {
        say(`This video is ${long}: videos can be up to ${VIDEO_MAX_S} seconds. Trim it, or add a screenshot of the best moment instead.`);
        return;
      }
    }
    say("Looking for the spot where it was taken…");
    let spot = null, info = null;
    try { spot = isVideo(f) ? await videoSpot(f) : await photoSpot(f); } catch {}
    if (!spot && !isVideo(f)) info = await aboutPhoto(f).catch(() => null);
    if (my !== job) return;
    if (spot) {
      gpsSpot = spot;
      await byGps(my);
    } else {
      // Taken just now on a phone (the camera in the browser keeps no spot): one tap uses where the phone is. An older
      // photo from a phone's camera, its location taken out (the photo picker does that unless Options → Location is
      // on): the tip to keep it.
      const taken = (info && info.taken) || f.lastModified || 0;
      const fresh = PHONE && "geolocation" in navigator && Math.abs(Date.now() - taken) < FRESH_MS && !/png/i.test(f.type || "");
      $("pfHere").hidden = !fresh;
      $("pfTip").hidden = fresh || !(info && info.camera);
      say("No spot saved in it. Reading the words in it…");
      await byWords(my, true);
    }
  }
  // Where the phone is: the map's blue dot when location is on (index.html sends "tf:you" with each fix), or else asked
  // for once on the tap.
  const PHONE = matchMedia("(pointer: coarse)").matches;
  let you = null, gpsYou = false;
  window.addEventListener("tf:you", (e) => { const d = e.detail || {}; if (okSpot(d.lat, d.lon)) you = { c: [d.lat, d.lon], acc: d.acc || 0, t: Date.now() }; });
  const hereNow = () => new Promise((ok) => navigator.geolocation.getCurrentPosition(
    (p) => ok(p.coords.accuracy <= 150 && okSpot(p.coords.latitude, p.coords.longitude) ? [p.coords.latitude, p.coords.longitude] : null),
    () => ok(null), { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 }));
  $("pfHere").addEventListener("click", async () => {
    const btn = $("pfHere"), was = job;
    let c = you && Date.now() - you.t < FRESH_MS && you.acc <= 100 ? you.c : null;
    if (!c) {
      btn.disabled = true; btn.textContent = "📍 Finding where you are…";
      c = await hereNow();
      btn.disabled = false; btn.textContent = "📍 I took it here, just now";
      if (was !== job) return;   // another picture since
      if (!c) { btn.disabled = true; btn.textContent = "📍 Couldn't get your location"; return; }
    }
    const my = ++job;
    gpsSpot = c.slice(); gpsYou = true;
    btn.hidden = true; $("pfTip").hidden = true; $("pfAreas").hidden = true;
    byGps(my);
  });
  $("pfGo").addEventListener("click", () => {
    const my = ++job;
    if (gpsSpot) byGps(my);
    else byWords(my, !!file && !$("pfRead").value.trim() && $("pfReadBox").hidden);
  });
  $("pfWords").addEventListener("click", () => { const my = ++job; gpsSpot = null; $("pfWords").hidden = true; byWords(my, true); });

  // ---------- 1. the spot where it was taken ----------
  const scripts = new Map();
  function loadScript(src) {
    if (!scripts.has(src)) scripts.set(src, new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = src; s.async = true; s.onload = res; s.onerror = () => { scripts.delete(src); rej(new Error("couldn't load " + src)); };
      document.head.append(s);
    }));
    return scripts.get(src);
  }
  const okSpot = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0);
  // JPEG, HEIC (iPhone) and TIFF photos: the EXIF GPS block, read by exifr.
  async function photoSpot(f) {
    await loadScript(EXIFR);
    const g = await window.exifr.gps(f);
    return g && okSpot(g.latitude, g.longitude) ? [g.latitude, g.longitude] : null;
  }
  // Whether it's a phone or camera's own photo (its make or model is in it, unlike a screenshot or a picture saved from
  // online), and when it was taken (the picker keeps that even when it takes the location out; iPhone files picked
  // from the library can carry today's date as their file date).
  async function aboutPhoto(f) {
    await loadScript(EXIFR);
    const t = (await window.exifr.parse(f, { gps: false })) || {};
    const when = t.DateTimeOriginal || t.CreateDate;
    return { camera: !!(t.Make || t.Model), taken: when instanceof Date && !isNaN(when) ? when.getTime() : 0 };
  }
  // MOV and MP4 videos: phones write the spot as an ISO 6709 string ("+49.7016-123.1558+045.000/") in the moov box:
  // Apple under com.apple.quicktime.location.ISO6709, Android and older iPhones in udta/©xyz. moov is often at the end.
  async function videoSpot(f) {
    let pos = 0;
    while (pos + 8 <= f.size) {
      const h = new DataView(await f.slice(pos, pos + 16).arrayBuffer());
      let size = h.getUint32(0), hdr = 8;
      const type = String.fromCharCode(h.getUint8(4), h.getUint8(5), h.getUint8(6), h.getUint8(7));
      if (size === 1 && h.byteLength >= 16) { size = h.getUint32(8) * 2 ** 32 + h.getUint32(12); hdr = 16; }
      else if (size === 0) size = f.size - pos;
      if (size < hdr) return null;
      if (type === "moov") {
        if (size > 64e6) return null;
        const text = new TextDecoder("latin1").decode(await f.slice(pos, pos + size).arrayBuffer());
        const m = text.match(/(?:ISO6709|©xyz)[\s\S]{0,400}?([+-]\d{1,2}\.\d{3,})([+-]\d{1,3}\.\d{3,})/) || text.match(/([+-]\d{1,2}\.\d{4,})([+-]\d{1,3}\.\d{4,})[+-/]/);
        return m && okSpot(+m[1], +m[2]) ? [+m[1], +m[2]] : null;
      }
      pos += size;
    }
    return null;
  }

  // Metres from p to the segment a-b, on a flat map around p (fine at trail scale).
  function segDist(p, a, b, kx) {
    const ax = (a[1] - p[1]) * kx, ay = (a[0] - p[0]) * 111320, bx = (b[1] - p[1]) * kx, by = (b[0] - p[0]) * 111320;
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
    return Math.hypot(ax + t * dx, ay + t * dy);
  }
  function wayDist(p, geom) {
    const kx = 111320 * Math.cos(p[0] * Math.PI / 180);
    let best = Infinity;
    for (let i = 1; i < geom.length; i++) best = Math.min(best, segDist(p, geom[i - 1], geom[i], kx));
    return geom.length === 1 ? segDist(p, geom[0], geom[0], kx) : best;
  }
  async function zonesAround(p) {
    const b = L.latLng(p).toBounds(2 * FAR_M);
    let zones = F.zones.filter((z) => z.bounds.intersects(b));
    if (!zones.length) { await F.caIndexLoad(); zones = F.caZonesIn([b]); }
    return zones;
  }
  function showPin(p) {
    if (pin) pin.remove();
    // The app's pin (MTB bug hunt M7: an emoji in a box of its own, never spread from the pins beside it).
    const look = window.tfPin ? window.tfPin(window.tfLine ? window.tfLine("📷", 16) : "", { c: "#e0262b", cls: "pf-pin" }) : "📷";
    pin = L.marker(p, { icon: L.divIcon({ className: window.tfPin ? "" : "pf-pin", html: look, iconSize: [30, 30], iconAnchor: [15, 15] }), title: "Where the photo or video was taken" })
      .bindPopup(`Where the photo or video was taken<br><button type="button" class="linkish" data-pf-unpin>Remove this pin</button>`).addTo(map);
    pin.on("popupopen", (e) => { const b = e.popup.getElement().querySelector("[data-pf-unpin]"); if (b) b.onclick = () => { pin.remove(); pin = null; }; });
  }
  async function byGps(my) {
    const p = gpsSpot;
    say(`${gpsYou ? "Taken where you are" : "Taken at"} ${p[0].toFixed(5)}, ${p[1].toFixed(5)}. Finding the trail there…`);
    showPin(p);
    $("pfWords").hidden = false;
    const zones = await zonesAround(p);
    if (!zones.length) { if (my === job) show([], "It was taken outside the areas the app has trail lists for. The camera pin on the map shows the spot: tap the trail under it."); return; }
    const lists = await Promise.all(zones.map((z) => F.mtbWays(z).catch(() => null)));
    if (my !== job) return;
    const ways = new Map();
    lists.forEach((l) => (l || []).forEach((w) => ways.set(w.id, w)));
    const near = [...ways.values()].map((w) => ({ w, d: wayDist(p, w.geom) })).filter((x) => x.d <= FAR_M).sort((a, b) => a.d - b.d);
    // One row per named trail (its nearest piece), and each unnamed trail on its own.
    const rows = [], seen = new Set();
    const close = near.filter((x) => x.d <= NEAR_M);
    for (const x of (close.length ? close : near.slice(0, 12))) {
      const name = x.w.tags.name || x.w.tags["mtb:name"];
      const key = name ? "n:" + F.norm(name) : "w:" + x.w.id;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({ x, name, g: name ? groupFrom(name, x.w, ways) : null });
      if (rows.length >= 6) break;
    }
    const fmt = (d) => d < 15 ? "right on it" : d < 1000 ? `${Math.round(d / 5) * 5} m away` : `${(d / 1000).toFixed(1)} km away`;
    const res = rows.map((r, i) => ({
      name: r.name || "Unnamed trail", tags: r.x.w.tags, best: i === 0 && r.x.d <= ON_M,
      conf: i === 0 && r.x.d <= ON_M ? "Taken on it" : r.x.d <= NEAR_M ? "Nearby" : "Nearest",
      meta: [F.kindOf(r.x.w.tags), F.zoneOf(L.latLng(p)), "taken " + fmt(r.x.d)].filter(Boolean).join(" · "),
      open: r.g ? () => F.show(r.g) : () => F.openWay(r.x.w.id, L.latLng(p)),
      zone: F.zoneOf(L.latLng(p)),
      save: { name: r.name || "Unnamed trail", type: "way", ids: r.g ? r.g.items.map((i) => i.id) : [r.x.w.id], zone: (F.zones.find((z) => z.bounds.contains(L.latLng(p))) || { id: F.zoneOf(L.latLng(p)) }).id, c: p, method: "gps" },
    }));
    map.setView(p, Math.max(map.getZoom(), 15));
    if (my !== job) return;
    say(rows.length ? "Found from the spot where it was taken." : "No MTB trail near the spot where it was taken.");
    show(res, close.length ? "" : rows.length ? `No MTB trail within ${NEAR_M} m of the spot, so these are the nearest ones. The camera pin on the map shows where it was taken.`
      : "The camera pin on the map shows where it was taken. It may be on a path the app doesn't count as an MTB trail: tap it on the map.");
    testEnd(my);
  }
  // The pieces of a named trail around the one found, for opening it whole (like a pick in the name search).
  function groupFrom(name, w, ways) {
    const mid = (x) => x.geom[x.geom.length >> 1];
    const pieces = [...ways.values()].filter((x) => (x.tags.name || x.tags["mtb:name"]) === name && L.latLng(mid(x)).distanceTo(mid(w)) < 4000);
    const c = mid(w);
    return { name, type: "w", kind: F.kindOf(w.tags), tags: w.tags, zone: F.zoneOf(L.latLng(c)), center: L.latLng(c), items: pieces.map((x) => ({ t: "w", id: x.id, c: mid(x), tags: x.tags })) };
  }

  // ---------- 2. no spot: the words in it ----------
  async function imageCanvas(src) {
    const img = new Image();
    img.decoding = "async";
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error("this picture can't be opened here")); img.src = src; });
    return toCanvas(img, img.naturalWidth, img.naturalHeight);
  }
  function toCanvas(el, w, h) {
    const k = Math.min(1, MAX_SIDE / Math.max(w, h));
    const c = document.createElement("canvas");
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext("2d").drawImage(el, 0, 0, c.width, c.height);
    return c;
  }
  function inverted(src) {
    const c = document.createElement("canvas");
    c.width = src.width; c.height = src.height;
    const x = c.getContext("2d");
    x.filter = "grayscale(1) invert(1) contrast(1.6)";
    x.drawImage(src, 0, 0);
    return c;
  }
  // A video's length in seconds (0 when the browser can't tell: then its size limit is enough).
  async function videoLength(src) {
    const v = document.createElement("video");
    v.muted = true; v.preload = "metadata"; v.src = src;
    const d = await new Promise((res) => { const t = setTimeout(() => res(0), 8000); v.addEventListener("loadedmetadata", () => { clearTimeout(t); res(v.duration); }, { once: true }); v.addEventListener("error", () => { clearTimeout(t); res(0); }, { once: true }); });
    v.removeAttribute("src"); v.load();
    return Number.isFinite(d) ? d : 0;
  }
  // A few frames spread through the video (text on a video often shows for only a second or two).
  async function videoFrames(src, my) {
    const v = document.createElement("video");
    v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = src;
    const wait = (ev, ms) => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error("timeout")), ms); v.addEventListener(ev, () => { clearTimeout(t); res(); }, { once: true }); });
    await wait("loadeddata", 15000);
    const dur = v.duration && Number.isFinite(v.duration) ? v.duration : 0;
    const n = dur < 1.5 ? 1 : VIDEO_FRAMES, out = [];
    for (let i = 0; i < n; i++) {
      if (my !== job) break;
      const t = n === 1 ? Math.min(dur / 2, 0.5) : dur * (0.06 + 0.88 * i / (n - 1));
      try { v.currentTime = t; await wait("seeked", 6000); out.push(toCanvas(v, v.videoWidth, v.videoHeight)); } catch {}
    }
    v.removeAttribute("src"); v.load();
    return out;
  }
  // A small JPEG of a picture or frame (base64, no header), for the AI and for a saved match.
  // A 64-bit fingerprint of the picture (difference hash): the same picture, resized or recompressed, gives nearly the
  // same one. Saved with a confirmed match so the same picture later finds that trail.
  function dhash(c) {
    const s = document.createElement("canvas");
    s.width = 9; s.height = 8;
    const x = s.getContext("2d", { willReadFrequently: true });
    x.drawImage(c, 0, 0, 9, 8);
    const d = x.getImageData(0, 0, 9, 8).data, g = (i) => d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
    let out = "";
    for (let y = 0; y < 8; y++) {
      let n = 0;
      for (let i = 0; i < 8; i++) n = (n << 1) | (g(y * 9 + i) > g(y * 9 + i + 1) ? 1 : 0);
      out += n.toString(16).padStart(2, "0");
    }
    s.width = s.height = 0;
    return out;
  }
  const hamming = (a, b) => {
    if (a.length !== b.length) return 99;
    let n = 0;
    for (let i = 0; i < a.length; i += 2) { let v = parseInt(a.slice(i, i + 2), 16) ^ parseInt(b.slice(i, i + 2), 16); while (v) { n += v & 1; v >>= 1; } }
    return n;
  };
  function jpeg(c) {
    const k = Math.min(1, AI_SIDE / Math.max(c.width, c.height)), s = document.createElement("canvas");
    s.width = Math.round(c.width * k); s.height = Math.round(c.height * k);
    s.getContext("2d").drawImage(c, 0, 0, s.width, s.height);
    const url = s.toDataURL("image/jpeg", 0.8);
    s.width = s.height = 0;
    return url.slice(url.indexOf(",") + 1);
  }
  // The picture, or a few frames of the video, ready to read; the small copies for the AI made from them (media).
  async function frames(my) {
    const canvases = isVideo(file) ? await videoFrames(thumbUrl, my) : [await imageCanvas(thumbUrl)];
    if (!canvases.length) throw new Error("no frames could be taken from the video");
    // Up to 3 frames spread through the video (the middle ones), or the picture.
    const pick = canvases.length <= 3 ? canvases : [canvases[1], canvases[Math.floor(canvases.length / 2)], canvases[canvases.length - 2]];
    media = { jpegs: pick.map(jpeg), hash: dhash(pick[0]), sky: null };
    // The line where the sky meets the mountains, if the picture (or a frame) has one: the one read over most columns.
    if (window.tfSkyline && window.tfSkyline.read) {
      for (const c of pick) { let k = null; try { k = window.tfSkyline.read(c); } catch {} if (k && (!media.sky || k.cols > media.sky.cols)) media.sky = k; }
    }
    return canvases;
  }
  async function readWords(my, canvases) {
    say("Getting the word reader ready (about 7 MB the first time)…", 0);
    await loadScript(TESS);
    let part = 0;
    const worker = await window.Tesseract.createWorker("eng", 1, {
      ...TESS_OPTS,
      logger: (m) => {
        if (my !== job) return;
        if (m.status === "recognizing text") say(canvases.length > 1 ? `Reading the words in frame ${part + 1} of ${canvases.length}…` : "Reading the words…", (part + m.progress) / canvases.length);
        else if (/loading|initializ/.test(m.status)) say("Getting the word reader ready (about 7 MB the first time)…", m.progress);
      },
    });
    const lines = [];
    try {
      for (; part < canvases.length && my === job; part++) {
        let { data } = await worker.recognize(canvases[part]);
        // Light words on a dark screen or a busy video: little comes out, so read a dark-on-light copy too.
        if ((data.lines || []).filter((l) => l.confidence >= 45).length < 3 && my === job) {
          const more = (await worker.recognize(inverted(canvases[part]))).data;
          data = { lines: (data.lines || []).concat(more.lines || []), text: (data.text || "") + "\n" + (more.text || "") };
        }
        (data.lines || []).forEach((l) => {
          const words = (l.words || []).filter((w) => w.confidence >= 45).map((w) => w.text);
          const t = words.join(" ").trim();
          if (t && /[a-z]{2}/i.test(t) && !lines.includes(t)) lines.push(t);
        });
        if (!data.lines && data.text) data.text.split("\n").forEach((t) => { t = t.trim(); if (t && !lines.includes(t)) lines.push(t); });
      }
    } finally {
      worker.terminate();            // frees the reader's memory (phones)
      canvases.forEach((c) => { c.width = c.height = 0; });
    }
    return lines.join("\n");
  }
  // The AI looks at the picture (supabase/functions/which-trail). null when it isn't set up, fails, is too slow or has
  // nothing; aiWhy then says why, shown under the picture so a screenshot tells what went wrong.
  let aiWhy = "", aiDetail = "";   // why the AI was skipped; the function's note on each model (for the accuracy test)
  let aiBusy = false;      // the AI is still looking (started while the words were read)
  async function askAI(my, read, quiet = false) {
    aiWhy = ""; aiDetail = "";
    const acct = window.tfAccount;
    if (aiOff || !media || !media.jpegs.length || !acct || !acct.enabled) return null;
    const area = $("pfArea").selectedOptions[0];
    const key = [$("pfCaption").value.trim(), $("pfArea").value].join("|");
    if (ai && aiKey === key) return ai;      // once per picture and description: the free AI allows only so many a day
    // Google's AI only after a yes (welcome.js tfAiConsent: Apple 5.1.2(i), Gemini is 18 or older).
    if (window.tfAiConsent && !(await window.tfAiConsent.ask("photo"))) { aiWhy = "Google's AI is off (your choice): turn it on in You, Google's AI (☰ Menu on a computer)."; return null; }
    if (my !== job) return null;
    if (!quiet) say(`The AI is looking at the picture (mountains, rock, lakes, words)… up to ${AI_WAIT / 1000} s`, 0.9);
    aiBusy = true;
    const look = async () => {
      await acct.load();
      if (!acct.client) return null;
      const lm = (await landmarkList()).map((l) => l.name);
      const { data, error } = await acct.client.functions.invoke(AI_FN, { timeout: AI_WAIT, body: {
        images: media.jpegs, text: read.slice(0, 2000), description: $("pfCaption").value.slice(0, 800), area: $("pfArea").value ? area.textContent : "", landmarks: lm } });
      if (error) {
        const st = error.context && error.context.status;
        let msg = "";
        try { const j = await error.context.json(); msg = j.error || ""; aiDetail = j.detail || ""; } catch { /* not JSON */ }
        const plain = { 401: "the AI isn't available right now", 404: "not available yet", 546: "it took too long", 504: "too slow" };
        aiWhy = msg || (st ? plain[st] || "the AI didn't answer" : error.name === "AbortError" || /abort/i.test(error.message || "") ? "too slow" : error.message || "failed");
        if (st === 404 || st === 503 || /Failed to send/i.test(error.message || "")) aiOff = true;   // not set up (or key refused): don't ask again this visit
        return null;
      }
      if (!data || !data.ok) { aiWhy = "it found nothing it could name"; return null; }
      return data;
    };
    // A hard stop too, in case loading the account library or the network hangs.
    const late = new Promise((res) => setTimeout(() => res("late"), AI_WAIT + 2000));
    const got = await Promise.race([look().catch((e) => { aiWhy = e && e.message || "failed"; return null; }), late]);
    aiBusy = false;
    if (my !== job) return null;
    if (got === "late") { aiWhy = "too slow"; aiSlow++; if (aiSlow >= 2) aiOff = true; return null; }
    if (got) { ai = got; aiKey = key; }
    return got;
  }
  async function byWords(my, read) {
    if (pin && !gpsSpot) { pin.remove(); pin = null; }
    // A new search: last search's list, note, question and AI line go, so nothing stale shows while this one runs.
    shown = []; $("pfRes").innerHTML = ""; $("pfNote").textContent = ""; $("pfAreas").hidden = true; $("pfAi").hidden = true; $("pfCmp").hidden = true;
    // Faster (alex, 2026-11-18): the AI starts looking at the picture right away, while the words in it are read on the
    // phone (before, it waited for them: up to a minute before any list). The words read go to the AI only as a hint,
    // and it reads the picture itself. As soon as the words are read, a first list from them (and the description and
    // the area picked) shows, marked as a first look, and the full list replaces it when the AI has answered.
    let aiP = null;
    if (read && file) {
      try {
        const canvases = await frames(my);
        if (my !== job) return;
        if (!(ai && aiKey === [$("pfCaption").value.trim(), $("pfArea").value].join("|"))) aiP = askAI(my, "", true);
        const text = await readWords(my, canvases);
        if (my !== job) return;
        $("pfRead").value = text;
        $("pfReadBox").hidden = false;
      } catch (e) {
        if (my !== job) return;
        say(`Couldn't read the words in it (${(window.tfErrText ? window.tfErrText(e) : e.message)}).`);
      }
      if (aiP && my === job) await firstLook(my, aiP);
    }
    const seen = file ? await (aiP || askAI(my, $("pfRead").value)) : null;
    if (my !== job) return;
    if (TEST) TEST.diag = { words: core(words($("pfRead").value)).length, why: aiWhy, detail: aiDetail,
      ai: seen ? { model: seen.model || "", places: seen.places, landmarks: seen.landmarks, views: seen.views || [], terrain: seen.terrain || [], guesses: seen.guesses.map((g) => g.trail), vp: seen.viewpoint || null,
        rev: seen.online ? seen.online.error || `${(seen.online.pages || []).length} pages` : "off" } : null };
    // The pages that show the same picture online (reverse image search): their titles and addresses count like a caption.
    // Not Google's tags for the picture (its best guess and the things it links to it): they say what it shows, not what
    // it's called. 2026-10-25: "Hybrid bicycle" made Squamish's Hybrid the Best match for an Out There picture from
    // Whistler, "Cross-country cycling" listed Cross, and "Mountain bike" Mountain Dyke and Burke Mountain.
    const on = seen && seen.online, pages = on && Array.isArray(on.pages) ? on.pages : [];
    const rev = pages.map((p) => { let path = ""; try { const u = new URL(p.url); path = decodeURIComponent(u.pathname + " " + (u.searchParams.get("v") ? "" : u.search)); } catch {} return p.title + "\n" + path.replace(/[-_/.+=&?]+/g, " "); }).join("\n");
    $("pfAi").hidden = !seen && !aiWhy;
    $("pfAi").textContent = seen && !seen.scene && pages.length ? "" : seen ? `The AI sees${seen.ms ? ` (${Math.round(seen.ms / 1000)} s)` : ""}: ` + seen.scene + (seen.landmarks.length ? ` Landmarks: ${seen.landmarks.join(", ")}.` : "") + (seen.viewpoint && seen.viewpoint.where ? ` Taken around: ${seen.viewpoint.where}.` : "")
      : aiWhy ? `AI check skipped (${aiWhy}): matching the words, your description and landmarks.` : "";
    // Report this answer (feedback.js): the AI's own words about the picture.
    if (seen && seen.scene && $("pfAi").textContent && window.tfFeedback && window.tfFeedback.aiReportBtn) $("pfAi").insertAdjacentHTML("beforeend", " " + window.tfFeedback.aiReportBtn("photo", seen.scene));
    // This person's AI photo searches for today are used up (the function's per-person limit; 3 a day once the app is
    // public, go-public checklist item 26): say it plainly, with when it comes back (alex, 2026-11-02).
    if (!seen && /daily limit is reached/i.test(aiWhy)) {
      $("pfAi").innerHTML = `<div class="pf-limit"><b>You've used today's AI photo searches.</b> <span>Come back tomorrow for more.</span> <span>Until then, photo find still uses the spot saved in the photo, the words in it and your description.</span></div>`;
      $("pfAi").hidden = false;
    }
    // Where the same picture is online: a link to each page (the rider can read the post there).
    if (pages.length || (on && on.error)) {
      const box = document.createElement("div");
      box.className = "src";
      box.innerHTML = pages.length ? `Same picture found online: ` + pages.slice(0, 5).map((p) => { let h = "page"; try { h = new URL(p.url).hostname.replace(/^www\./, ""); } catch {} return `<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer" title="${esc(p.title)}">${esc(h)}</a>`; }).join(" ")
        : esc(`Reverse image search skipped (${on.error}).`);
      $("pfAi").append(box);
      $("pfAi").hidden = false;
    }
    // The AI's places and landmarks first, then the trail names it read or guessed (so a hit there says "AI named it").
    // Without the province or country ("British Columbia" isn't "Columbia Trail" in Golden).
    const aiSaw = seen ? [...seen.places.map((p) => p.replace(/,?\s*\b(british columbia|b\.?c\.?|canada|alberta)\b\.?/gi, "").trim()), ...seen.landmarks].join("\n") : "";
    // Only names the AI read in the picture count as named: its own guesses lift a trail, or add one by that name near
    // where it places the photo (below).
    const aiNames = seen ? seen.trail_names.join("\n") : "";
    const own = [$("pfCaption").value, $("pfRead").value].join("\n"), text = [own, rev, aiSaw, aiNames].join("\n");
    // Saved with a confirmed match: the rider's and the picture's words, and what the AI saw (not its trail guesses).
    lastText = seen ? [own, ...seen.landmarks, ...seen.places, ...seen.terrain].join("\n") : own;
    // No words at all, and no AI look to go on (with one, a picture in the woods is still looked for in the area).
    if (!text.trim() && !seen) {
      say(file ? "No words found in it." : "Add a photo or video, or type what you know.");
      show([], "Paste the post's caption above, or type a trail or place name you saw, then tap Find the trail.");
      testEnd(my);
      return;
    }
    say("Matching the words with the trail names…", 0.95);
    let res;
    try { res = await match(text, my, seen, core(words([own, rev, aiSaw].join("\n"))).length, core(words(own + "\n" + rev)).length, rev.trim() ? core(words(own)).length : Infinity,
      words($("pfCaption").value).filter((w) => !STOP.has(w)).length); } catch (e) { if (my === job) say(`Couldn't load the trail names (${(window.tfErrText ? window.tfErrText(e) : e.message)}).`); return; }
    if (!res || my !== job) return;
    const n = res.rows.length;
    const sure = n && res.rows[0].conf !== "Possible";
    if (res.askArea) askWhere(res.askArea === "guess" && res.spot ? res.spot.where || "" : null);
    say((n ? (sure ? "Likely trails, best first." : "Possible trails, best first.") : "No trail name found in the words.") + tapArea());
    const where = res.places.length ? `It mentions ${res.places.slice(0, 3).join(", ")}. ` : "";
    const wd = res.woods, inWoods = wd ? `Nothing in the picture places it, so these are trails in ${wd.where}${wd.shows.length ? " with what it shows" : ""}. ` : "";
    show(res.rows, n ? where + inWoods + (sure ? "" : "None is a sure match: check the names against the post.")
      : where + "No trail name in the picture or caption matched a trail the app knows. Paste the caption, type a trail name you saw, or pick the area and try again.");
    // Not while the app asks where it was taken: the list is then from the wrong area more often than not (the AI's guess was
    // 20 to 80 km off), and the check runs on the right one after the tap.
    if (n && seen && !res.askArea) await compareOnline(my, res.rows, seen, res.more, wd, res.spot);
    testEnd(my);
  }
  // The first look: the words read in the picture, the description and the area picked, while the AI is still looking.
  // Only when there's something to go on and the AI hasn't answered yet; nothing is saved from it, and the full list
  // replaces it (the same rows when the AI adds nothing).
  async function firstLook(my, aiP) {
    let done = false;
    aiP.then(() => { done = true; }, () => { done = true; });
    await new Promise((r) => setTimeout(r, 0));
    if (done || my !== job) return;
    const waiting = () => say(`First look from the words. The AI is still looking at the picture (mountains, rock, lakes)… up to ${AI_WAIT / 1000} s`, 0.9);
    const own = [$("pfCaption").value, $("pfRead").value].join("\n");
    if (!core(words(own)).length && !$("pfArea").value) { waiting(); return; }
    let res = null;
    try { const n = core(words(own)).length; res = await match(own, my, null, n, n, Infinity, words($("pfCaption").value).filter((w) => !STOP.has(w)).length); } catch { res = null; }
    if (done || my !== job) return;
    waiting();
    if (!res || !res.rows.length) return;
    lastText = own;
    show(res.rows, "First look, from the words and the area only. The list updates when the AI has looked at the picture.");
    $("pfRes").classList.add("first");
  }
  // Nothing places the picture, or only the AI's guess (guess: its words for the spot), and no area is picked: where was
  // it? One tap looks at that area's trails (the AI's look stays: the free AI allows only so many looks a day).
  // The question sits under the list: the status line by the picture points to it (on a phone the list fills the screen).
  const tapArea = () => ($("pfAreas").hidden ? "" : " Say where it was taken (below) to search there.");
  function askWhere(guess = null) {
    const zs = F.regionHere().zones || [];
    const at = guess && (/^(above|below|near|around|on|in|at|by|over|under|along|between)\b/i.test(guess) ? guess : "around " + guess);
    $("pfAreas").innerHTML = `<span>${guess == null ? "Nothing in the picture says where it is. Where was it taken?"
      : `The AI only guesses ${at ? `it's ${esc(at)}` : "where it is"}: nothing in the picture shows the place. Where was it taken?`}</span>` +
      zs.map((z) => `<button type="button" class="btn" data-z="${esc(z.id)}">${esc(z.name.split(" (")[0])}</button>`).join("") +
      `<button type="button" class="btn" data-z="">Another area…</button>`;
    $("pfAreas").hidden = false;
  }
  $("pfAreas").addEventListener("click", (e) => {
    const b = e.target.closest("[data-z]");
    if (!b) return;
    if (!b.dataset.z) { card.scrollTop += $("pfArea").getBoundingClientRect().top - card.getBoundingClientRect().top - 60; $("pfArea").focus({ preventScroll: true }); return; }
    $("pfArea").value = b.dataset.z;
    $("pfAreas").hidden = true;
    if (ai) aiKey = [$("pfCaption").value.trim(), $("pfArea").value].join("|");
    const my = ++job;
    byWords(my, false);
  });

  // The online check (the function's "compare"): Google search on the likely trails (what riders and sites say they look
  // like), photos from those pages, geotagged photos near them and pictures riders confirmed, and (when the AI placed
  // the photo) pages, videos and geotagged photos from all around that spot, compared with this picture. The list is
  // already up; it's reordered when the answer comes, and trails where a close-looking photo was taken join it.
  // The AI's spot is often several km off (a slab 5 km from where it put the camera, In and Out Burger 6.7 km when it said
  // 1 km): look wide.
  const vpRadius = (vp) => Math.min(15, Math.max(8, vp.km * 2.5)) * 1000;
  // Trails that are parts of one: "Gouranga", "Gouranga Rock Ride" and "Lower Gouranga" are one trail to riders, and the
  // online check can't tell their pictures apart (2026-11-06: a Gouranga Rock Ride picture, Gouranga 2nd and the Rock Ride
  // not listed, twice). Under each of the first 3 trails, its nearest part within 3 km, right after
  // it (one only: the trails after it stay near the top). Under a proven one too: in 10 of 41 test runs to 2026-12-23 the Rock
  // Ride's picture matched a picture of Gouranga. It never takes its "Best match" away.
  async function withParts(rows) {
    const out = [], rest = [...rows], have = new Set(rows.map((r) => F.norm(r.name)));
    while (rest.length) {
      const r = rest.shift(), i = out.length;
      out.push(r);
      if (i >= 3 || r.part || !r.save) continue;
      const z = F.zoneById(r.save.zone), ws = core(words(r.name)), key = ws.filter((w) => w.length >= 4 && !GENERIC.has(w));
      if (!z || !key.length) continue;
      const at = L.latLng(r.save.c[0], r.save.c[1]);
      const parts = (await zoneNames(z).catch(() => [])).filter((g) => {
        if (out.some((x) => F.norm(x.name) === F.norm(g.name)) || g.ws.join(" ") === ws.join(" ") || g.center.distanceTo(at) > 3000) return false;
        const [a, b] = g.ws.length > ws.length ? [ws, g.ws] : [g.ws, ws];
        return a.length > 0 && a.every((w) => b.includes(w)) && a.some((w) => key.includes(w));
      }).sort((a, b) => a.center.distanceTo(at) - b.center.distanceTo(at)).slice(0, 1);
      // Further down already: moved up under it (as it is). Not listed: added.
      rest.unshift(...parts.map((g) => {
        const j = rest.findIndex((x) => F.norm(x.name) === F.norm(g.name));
        const why = `part of the same trail as ${r.name}`;
        if (j >= 0) { const [x] = rest.splice(j, 1); return { ...x, s: Math.max(x.s, r.s - 0.01), meta: x.meta + " · " + why, best: false, conf: x.conf === "Best match" ? "Likely" : x.conf, part: true }; }
        have.add(F.norm(g.name));
        return { ...rowOf({ g, s: r.s - 0.01, why: [why] }, "mixed"), best: false, conf: "Possible", part: true };
      }));
    }
    return out.slice(0, 10);
  }
  // Two checks side by side as one answer: each trail was in one of them. part: one of them didn't answer.
  function joinChecks(all) {
    const ok = all.filter((g) => g && g.ok);
    if (!ok.length) return all.find(Boolean) || null;
    const flat = (k) => ok.flatMap((g) => g[k] || []);
    return { ...ok[0], ranks: flat("ranks"), other: flat("other"), close: flat("close"), sources: flat("sources"), photos: ok.reduce((n, g) => n + (g.photos || 0), 0),
      ms: Math.max(...ok.map((g) => g.ms || 0)), model: [...new Set(ok.map((g) => g.model).filter(Boolean))].join(" + "), part: ok.length < all.length };
  }
  // vp: the AI's spot when it stands (match() says), photos from around it are compared too.
  async function compareOnline(my, rows, seen, more = [], woods = null, vp = null) {
    const acct = window.tfAccount, ok = (r) => r.save && r.name !== "Unnamed trail";
    // Riders' pictures of the trails there (one each), when there are any: the check compares only with those, a few at a
    // time. In 410 test pictures to 2026-12-23 it got 9 to 16 photos at once, online ones of the wider area too, and was sure
    // of a wrong trail as often as of the right one: often the trail whose photo came next. With 5 riders' pictures alone the
    // same pictures found their trail 3 times out of 4. A trail without a picture isn't sent: the AI only guesses about it.
    const taught = [...rows, ...more].filter((r) => ok(r) && r.taught).slice(0, 2 * CMP_MAX), riders = woods ? taught.length > 0 : taught.length > 1;
    let only = riders;
    const listed = rows.filter(ok).slice(0, 8);
    let list = only ? taught : listed;
    more = more.filter((r) => ok(r) && !list.some((x) => F.norm(x.name) === F.norm(r.name))).slice(0, 30);
    if (aiOff || !list.length || !media || !acct || !acct.client) return;
    if (window.tfAiConsent && !window.tfAiConsent.ok()) return;   // the online check goes to Google too
    if (TEST && TEST.diag) TEST.diag.before = list.map((r) => r.name);
    const out = $("pfCmp"), key = aiKey + "|" + list.map((r) => r.name + "@" + r.save.zone).join(",");
    let got = cmp && cmpKey === key ? cmp : null, why = "";
    if (!got) {
      out.hidden = false;
      out.textContent = only ? `Comparing your picture with riders' pictures of these trails… up to ${CMP_WAIT / 1000} s`
        : `Looking for photos of ${list.length > 1 ? "these trails" : "this trail"}${vp ? " and of riding around where it seems taken" : ""} to compare with yours… up to ${CMP_WAIT / 1000} s`;
      const base = { mode: "compare", images: media.jpegs, scene: seen.scene, description: $("pfCaption").value.slice(0, 800), skip: skipIds.length ? skipIds : undefined };
      const trail = (r) => ({ name: (only && r.taught) || r.name, area: r.zone, kind: r.kind, c: only ? null : r.save.c });   // c: online photos taken near it are looked for too
      const askOne = (more) => acct.client.functions.invoke(AI_FN, { timeout: CMP_WAIT, body: { ...base, ...more } }).then(async ({ data, error }) => {
        if (!error) return data;
        let msg = "";
        try { msg = (await error.context.json()).error || ""; } catch { /* not JSON */ }
        why = msg || (error.context && error.context.status === 546 ? "it took too long" : "it failed");
        return null;
      }).catch(() => { why = "it failed"; return null; });
      // woods: true asks the function for riders' pictures, one per trail. The two checks get every second trail each, so
      // both hold likely ones.
      const sets = list.length > CMP_FEW ? [0, 1].map((k) => list.filter((_, i) => i % 2 === k)) : [list];
      // view: the AI placed it from what's in the background, so that counts too (not only the trail itself).
      const full = () => askOne({ trails: list.map(trail), more: more.length ? more.map((r) => ({ name: r.name })) : undefined,
        // In the woods: the area's middle and size.
        spot: vp || (woods ? { lat: woods.c[0], lon: woods.c[1], km: woods.km, where: woods.where } : undefined), woods: woods ? true : undefined });
      const look = !only ? full() : Promise.all(sets.map((l) => askOne({ trails: l.map(trail), woods: true, view: woods ? undefined : true }))).then(joinChecks).then((g) => {
        // None of those trails' pictures could be read: the check on the listed trails instead.
        if (!g || g.ok || g.photos || !listed.length) return g;
        only = false; list = listed;
        return full();
      });
      got = await Promise.race([look, new Promise((res) => setTimeout(() => { why = "too slow"; res(null); }, CMP_WAIT + 2000))]);
      if (my !== job) return;
      if (got && got.ok && !got.part) { cmp = got; cmpKey = key; }
    }
    if (TEST && TEST.diag) TEST.diag.cmp = got ? { ok: !!got.ok, model: got.model || "", searched: !!got.searched, noSearch: got.noSearch || "", photos: got.photos || 0, why: got.why || "", detail: got.detail || "",
      close: (got.close || []).map((c) => `${c.trail || "?"} ${c.close}${c.proof ? " with proof" : ""}${c.confirmed ? " (a rider's)" : ""}`),
      ranks: (got.ranks || []).map((k) => [k.trail, k.fit, !!k.proof]), other: (got.other || []).map((k) => [k.trail, k.fit]) } : { ok: false, why };
    if (!got || !got.ok) {
      out.hidden = false;
      out.textContent = `Online check skipped (${got ? got.why || got.noSearch || "found nothing" : why}).`;
      return;
    }
    // Each trail's fit (0-1) moves it up or down; a found photo of the same place counts extra, a picture a rider
    // confirmed more. Above 0.6 the online check had to say what lines up (the same rock, tree, skyline): proof.
    // It never makes a "Best match" on its own: the free AI calls look-alikes the same place, proof and all (2026-10-24:
    // one unofficial bridge line, an unofficial slab line, Hanging Gardens and Peak Express Traverse, each 0.7 to 1 "with proof", all wrong).
    // That stays for the trail's name in the words or a past confirmed match.
    const fitOf = new Map((got.ranks || []).map((k) => [F.norm(String(k.trail).replace(/^\s*\d+[.)]\s*/, "").replace(/\s*\(.*$/, "")), k]));
    const fitFor = (r) => (r.taught && fitOf.get(F.norm(r.taught))) || fitOf.get(F.norm(r.name));
    const fitted = (r, k) => ({ ...r, s: r.s + 0.4 * (k.fit - 0.5) + (k.photo ? 0.1 : 0) + (k.confirmed && k.fit > 0.6 ? 0.15 : 0), web: k });
    let next = shown.map((r) => { const k = fitFor(r); return k ? fitted(r, k) : r; });
    // A trail checked from further down the list (taught, in the woods) joins it when it fits.
    for (const r of list) {
      const k = fitFor(r);
      if (k && k.fit > 0.5 && !next.some((x) => F.norm(x.name) === F.norm(r.name))) next.push(fitted(r, k));
    }
    // A listed trail whose picture a rider confirmed is the same place (with proof) goes to the top, as a confirmed
    // picture of a trail around there does (below): 2026-10-27, Top of the World's own picture matched, and it stayed
    // under Lord of the Squirrels, the AI's guess.
    const lift = Math.max(...next.map((r) => r.s), STRONG) + 0.05;
    next.forEach((r) => { if (r.web && r.web.confirmed && r.web.fit >= 0.8) r.s = Math.max(r.s, lift + 0.1 * (r.web.fit - 0.8)); });
    // A trail further down that the AI knows the picture is from joins the list.
    for (const k of got.other || []) {
      const r = more.find((x) => F.norm(x.name) === F.norm(String(k.trail)));
      // Above 0.6 only (that needs its proof): every "knows it's" at 0.5 or 0.6 in the 2026-11-06 runs was wrong.
      if (r && k.fit > 0.6 && !next.some((x) => F.norm(x.name) === F.norm(r.name)))
        next.push({ ...r, s: r.s + 0.4 * (k.fit - 0.5), web: { fit: k.fit, why: k.why, proof: k.proof, photo: null } });
    }
    // Photos from around the spot that look close, even if not the same place: the trails where they were taken (or the
    // one their page is about) go up, or join the list.
    const around = vp && (got.close || []).length ? (await trailsNear([L.latLng(vp.lat, vp.lon)], vpRadius(vp), 600)).list : [];
    const found = [];
    for (const c of got.close || []) {
      // 0.6 or less is the check's "very like it, but nothing lines up": the same kind of forest or rock, which many
      // trails around there have. In the 2026-11-06 runs every such photo pointed to the wrong trails (Green Therapy,
      // Trespasser and On the Rocks for an Out There picture; four unnamed ones put Rudy's, Let It Go and Cop Killer over
      // Cream Puff). Only a photo it calls closer than that moves the list.
      if (!(c.close > 0.6)) continue;
      let gs = c.trail ? around.filter((g) => F.norm(g.name) === F.norm(c.trail)).slice(0, 1) : [];
      // A photo of a named trail: that trail, looked for by its name around where the photo is (3 km: the spot saved with a
      // rider's picture can be the trail's middle, and a long trail's pieces are measured from their own middles).
      if (!gs.length && c.trail && c.at) gs = (await trailsNear([L.latLng(c.at[0], c.at[1])], 3000, 2000)).list.filter((g) => F.norm(g.name) === F.norm(c.trail)).slice(0, 1);
      // Only a photo known by its spot alone lifts the trails next to it. One of a named trail the list doesn't have (left
      // out of the public map, or renamed) lifts nothing: 2026-11-06, a rider's Cowboy Town picture matched and Skookum and
      // Fred, its neighbours, went to the top instead.
      if (!gs.length && !c.trail && c.at) gs = (await trailsNear([L.latLng(c.at[0], c.at[1])], 600)).list.slice(0, 2);
      if (my !== job) return;
      const why = c.confirmed ? `${c.close >= 0.8 ? "looks like the same place as" : "looks close to"} a picture a rider confirmed on it`
        : `${c.close >= 0.8 ? "an online photo of the same place" : "an online photo that looks close"}${c.at ? " was taken near it" : ""}`;
      for (const [i, g] of gs.entries()) {
        const web = { fit: c.close, why: c.why || why, proof: c.proof, photo: { img: c.img, page: c.page, title: c.title }, close: true };
        const have = next.find((r) => F.norm(r.name) === F.norm(g.name) && r.save && r.save.zone === g.zone.id);
        // A photo the AI calls the same place puts its trail at the top: one a rider confirmed, or one whose page names the
        // trail. A photo known only by where it was taken just lifts the trails there: the nearest one isn't necessarily the
        // one in the picture (an online photo of Mount Currie put an unofficial bridge line first for a Cream Puff picture).
        const top = c.close >= 0.8 && c.trail ? Math.max(...next.map((r) => r.s), STRONG) + 0.05 - 0.06 * i : 0;
        if (have) { if (!have.closeBy) { have.s = Math.max(have.s + 0.3 * c.close, top); have.closeBy = true; have.meta += " · " + why; if (!have.web || !have.web.photo) have.web = web; } }
        else next.push({ ...rowOf({ g, s: Math.max(0.45 + 0.45 * c.close, top), why: [why] }, "mixed"), web, closeBy: true });
        found.push(g.name);
      }
    }
    next = next.sort((a, b) => b.s - a.s).slice(0, 10);
    const top = next.length ? next[0].s : 0;
    next.forEach((r, i) => {
      r.best = i === 0 && !!r.sure && r.s >= STRONG && (next.length === 1 || next[1].s <= r.s - 0.049);
      r.conf = r.best ? "Best match" : r.s >= top - 0.05 && r.s >= STRONG ? "Likely" : "Possible";
    });
    next = await withParts(next);
    if (my !== job) return;
    show(next, $("pfNote").textContent);
    say((next[0].best ? "Likely trails, best first (checked online)." : "Possible trails, best first (checked online).") + tapArea());
    const src = (got.sources || []).map((w) => `<a href="${esc(w.uri)}" target="_blank" rel="noopener">${esc(w.title || "page")}</a>`).join("");
    out.innerHTML = `Checked online${got.ms ? ` (${Math.round(got.ms / 1000)} s)` : ""}: ${got.searched ? "Google search" : "no Google search" + (got.noSearch ? ` (${esc(got.noSearch)})` : "")}` +
      `${got.photos ? `, ${got.photos} photo${got.photos > 1 ? "s" : ""} compared with yours${got.area ? ` (${got.area} ${woods ? `riders' pictures from around ${woods.where}` : "from around where it seems taken"})` : ""}` : ""}.` +
      ` ${found.length ? `Close-looking photos point to: ${esc([...new Set(found)].join(", "))}.` : vp && !only ? "No photo from around there looked close." : ""}` +
      `${got.part ? " <span>Some of the trails couldn't be compared this time.</span>" : ""}` +
      (src ? `<div class="src">${src}</div>` : "") +
      // Google asks for its search suggestions to be shown wherever search results are used.
      (got.suggest ? `<iframe sandbox="allow-popups allow-popups-to-escape-sandbox" title="Google searches used" srcdoc="${esc(got.suggest)}"></iframe>` : "");
  }

  // ---------- matching words to trail names ----------
  const STOP = new Set(["trail", "trails", "the", "path", "of", "and"]);
  const SAME = { mt: "mount", mtn: "mountain", st: "saint", rd: "road", fsr: "road", n: "north", s: "south" };
  // One-word trail names that are everyday words (or app buttons in a screenshot) aren't counted on their own.
  const GENERIC = new Set(("upper lower main middle road access connector loop climb climbing descent downhill uphill bridge creek lake river mountain park view ridge summit peak " +
    // landscape words in a place's name ("Callaghan Valley" isn't the Valley Trail)
    "valley canyon meadow meadows pass basin glacier falls bluff bluffs bowl hill hills alpine island beach bay inlet sound range village town " +
    "north south east west home love life good best nice fun day time ride riding bike biking mtb enduro shred send follow following followers like likes liked comment comments reply " +
    "share save more view views search explore reels video photo story stories post posts message today yesterday week weeks year years ago km mile miles elevation gain moving " +
    "speed avg max time map maps segment segments strava trailforks kudos activity morning afternoon evening night lunch ride rides route routes forest woods dirt loam loamy " +   // wording-ok: words to skip, never shown
    "jump jumps drop drops flow fast steep tech gnar rock rocks roots root slab slabs berm berms line lines lap laps spring summer fall autumn winter snow rain sun sunny " +
    "wet dry dust dusty mud muddy easy hard green blue black double pro official unofficial new old first last big little long short high low great awesome epic sick " +
    // everyday words in a description ("it looks like ..., we can see ...")
    "look looks looking see seen seeing think maybe there here this that these those with from have picture photo pic pics image behind front just really kind sort " +
    "probably somewhere around where what which could would should they them their your very much also about over under near close far left right").split(" "));
  const PART = new Set(["upper", "lower", "middle", "top", "bottom"]);
  const words = (s) => F.norm(s).split(" ").filter(Boolean).map((w) => SAME[w] || w);
  const core = (ws) => { const c = ws.filter((w) => !STOP.has(w)); return c.length ? c : ws; };
  // A near miss holding an everyday word that isn't in the name is those words, not the name misread: "mountain bike" and
  // #mountainbike aren't Mountain Dyke, "on mountain" isn't Fox Mountain ("sun peak" is still Sun Peaks, "mount curry"
  // Mount Currie). run: the words found; ws: the name's.
  const EVERYDAY = new Set([...GENERIC, ..."a an on in at to my me we us it is be by up so no or as if do go am are was were has had not but for you our out off all any can its his her him she he one two get got let now too yes".split(" ")]);
  const otherWords = (run, ws) => {
    let parts = run;
    for (let i = 2; parts.length === 1 && i < run[0].length - 1; i++) if (EVERYDAY.has(run[0].slice(0, i)) && EVERYDAY.has(run[0].slice(i))) parts = [run[0].slice(0, i), run[0].slice(i)];
    const same = (a, b) => a === b || a + "s" === b || a === b + "s";
    return parts.some((w) => EVERYDAY.has(w) && !ws.some((x) => same(w, x)));
  };
  // A name with the little words and spaces gone: "In-N-Out Burger" and "In and Out Burger" are both "inoutburger".
  const LOOSE = new Set([...STOP, "n", "a"]);
  const loose = (s) => F.norm(s).split(" ").filter((w) => w && !LOOSE.has(w)).join("");
  const allowed = (len) => (len < 6 ? 0 : len <= 10 ? 1 : 2);

  const nameLists = new Map();      // zone id -> Promise of [{ name, key, ws, join, items, center, tags, zone, mtb }]
  function zoneNames(z) {
    if (!nameLists.has(z.id)) nameLists.set(z.id, F.nightly(`names-${z.id}.json`).then((f) => {
      const groups = [], byKey = new Map();
      ((f && f.items) || []).forEach((i) => {
        const name = i.tags.name || i.tags["mtb:name"];
        if (!name || !i.c) return;
        if (i.t === "w" && window.tfPubSecret && window.tfPubSecret(i.tags, i.c, i.id)) return;   // the public map never names a hidden trail
        const ws = core(words(name)), key = i.t + ":" + ws.join(" ");
        if (!ws.length) return;
        const same = byKey.get(key) || [];
        let g = same.find((g) => L.latLng(g.items[0].c).distanceTo(i.c) < 3000);
        if (!g) {
          const alt = ["alt_name", "official_name", "loc_name", "short_name"].flatMap((k) => (i.tags[k] || "").split(";")).map((s) => core(words(s))).filter((a) => a.length);
          if (PART.has(ws[0]) && ws.length > 1) alt.push(Object.assign(ws.slice(1), { part: true }));   // "Lower A-Line" is A-Line to riders
          g = { name, type: i.t, ws, alts: alt, items: [], tags: i.tags, zone: z };
          same.push(g); byKey.set(key, same); groups.push(g);
        }
        g.items.push(i);
        if (Object.keys(i.tags).some((k) => /^mtb(:|$)/.test(k))) g.tags = i.tags;
      });
      groups.forEach((g) => {
        g.center = L.latLng(g.items.reduce((s, i) => s + i.c[0], 0) / g.items.length, g.items.reduce((s, i) => s + i.c[1], 0) / g.items.length);
        g.mtb = g.type === "r" ? g.tags.route === "mtb" : Object.keys(g.tags).some((k) => /^mtb(:|$)/.test(k));
      });
      return groups;
    }));
    return nameLists.get(z.id);
  }

  // Places named in the words: riding areas (data/riding-areas.json), the zones' towns and a few nicknames.
  const ALIASES = [["north shore", "van"], ["north van", "van"], ["north vancouver", "van"], ["vancouver", "van"], ["fromme", "van"], ["seymour", "van"], ["cypress", "van"],
    ["squamish", "sqm"], ["whistler", "wh"], ["pemberton", "pem"], ["pemby", "pem"], ["lillooet", "lil"], ["chilcotin", "chil"], ["chilcotins", "chil"], ["gold bridge", "chil"],
    ["sunshine coast", "sun"], ["gibsons", "sun"], ["sechelt", "sun"], ["powell river", "pr"], ["coquitlam", "fv"], ["burke", "fv"], ["maple ridge", "fv"], ["abbotsford", "fv"],
    ["chilliwack", "fv"], ["princeton", "pri"], ["merritt", "mer"], ["kamloops", "kam"], ["sun peaks", "kam"], ["williams lake", "wl"], ["salmon arm", "shu"], ["vernon", "ver"],
    ["silver star", "ver"], ["kelowna", "kel"], ["west kelowna", "kel"], ["big white", "bwh"], ["penticton", "pen"], ["summerland", "pen"], ["osoyoos", "sok"], ["grand forks", "gfk"],
    ["christina lake", "gfk"], ["rossland", "ros"], ["castlegar", "ros"], ["nelson", "nel"], ["revelstoke", "rev"], ["revy", "rev"], ["golden", "gol"], ["invermere", "inv"],
    ["radium", "inv"], ["cranbrook", "cbk"], ["kimberley", "cbk"], ["fernie", "fer"], ["calgary", "yyc"], ["bragg creek", "brg"], ["canmore", "kan"], ["kananaskis", "kan"],
    ["banff", "bnf"], ["sea to sky", "r:all"], ["okanagan", "r:tok"], ["kootenay", "r:koot"], ["kootenays", "r:koot"]];
  let places = null;
  function placeList() {
    if (!places) places = F.nightly("riding-areas.json").then((f) => {
      const out = ALIASES.map(([n, id]) => ({ ws: words(n), label: n.replace(/\b\w/g, (c) => c.toUpperCase()), zones: zonesOf(id) }));
      ((f && f.areas) || []).forEach((a) => {
        if (!a.name || !a.c) return;
        const c = L.latLng(a.c), zones = F.zones.filter((z) => z.bounds.contains(c));
        const ws = words(a.name);
        out.push({ ws, label: a.name, zones, c });
        if (ws[0] === "mount" && ws.length > 1) out.push({ ws: ws.slice(1), label: a.name, zones, c });
      });
      return out.filter((p) => p.zones.length && p.ws.join("").length >= 4);
    });
    return places;
  }
  function zonesOf(id) {
    if (id.startsWith("r:")) { const r = F.regions.find((r) => r.id === id.slice(2)); return r ? r.zones : []; }
    const z = F.zoneById(id); return z ? [z] : [];
  }

  // Where a run of words (spaces ignored, like "half nelson" / "#halfnelson") matches, with the number of typos.
  function findIn(tokens, ws, joins) {
    // A number in a name isn't a typo: "Mount 7" isn't "Mount" (Garibaldi).
    const target = ws.join(""), k = ws.length, tol = /\d/.test(target) ? 0 : Math.min(allowed(target.length), 2);
    let best = null;
    for (let i = 0; i < tokens.length; i++) {
      for (const n of [k, k - 1, k + 1]) {
        if (n < 1 || i + n > tokens.length) continue;
        const run = joins(i, n);
        if (Math.abs(run.length - target.length) > tol) continue;
        const d = run === target ? 0 : F.editDist(run, target);
        if (d <= tol && (!best || d < best.d)) best = { d, at: i, n, how: "words" };
      }
      // A hashtag or user name that holds the whole name ("#halfnelsonsquamish").
      if (target.length >= 7 && tokens[i].length > target.length && tokens[i].includes(target) && !best) best = { d: 0, at: i, n: 1, how: "tag" };
    }
    return best;
  }
  // What a picture in the woods can show that the trail lists (OpenStreetMap tags) know about a trail: found in the AI's
  // words and the rider's description. gain lifts a trail that has it; like says so in its row. The alpine is checked on
  // the elevation tiles instead.
  const LOOKS = {
    wood: { re: /\b(wood(en)?|bridges?|boardwalks?|ladders?|skinn(y|ies)|north shore|log rides?|teeters?|planks?|stunts?)\b/, gain: 0.12, like: "wooden bridges" },
    rock: { re: /\b(slabs?|granite|bare rock|rock faces?|rock rolls?|rock slabs?)\b/, gain: 0.15, like: "bare rock" },
    road: { re: /\b(gravel|fire ?roads?|forest service roads?|logging roads?|double ?track|doubletrack)\b/, gain: 0.15, like: "a gravel road" },
    hard: { re: /\b(drops?|gaps?|very steep|technical|chutes?|cliffs?|exposed|exposure|rock gardens?|double black|pro ?lines?)\b/, gain: 0.08, like: "rated hard" },
    flow: { re: /\b(berms?|jumps?|tabletops?|flowy|flow trail|machine[- ]built|bike park|pump track)\b/, gain: 0.08, like: "jumps and berms" },
    water: { re: /\b(creeks?|streams?|waterfalls?|fords?|creek crossing)\b/, gain: 0.06, like: "creek crossings" },
    alpine: { re: /\b(alpine|above (?:the )?tree ?line|sub-?alpine|heather|scree|talus)\b/, gain: 0, like: "" },
  };
  const LEVEL = { green: 1, blue: 2, black: 3, dbl: 4, pro: 5 };
  // The same things on a trail: from its pieces' tags (bridges, surface, a track), its rating, and its name or description
  // ("a log bridge line", "rock roll line").
  function looksOf(g) {
    const ts = [g.tags, ...g.items.map((i) => i.tags)].filter(Boolean);
    const text = F.norm([g.name, ...ts.map((t) => t.description || "")].join(" "));
    const lv = Math.max(0, ...ts.map((t) => LEVEL[F.difficulty ? F.difficulty(t) : ""] || 0));
    const bridge = (t) => /^(yes|boardwalk|log|trestle)$/.test(t.bridge || "");
    return {
      wood: ts.some((t) => bridge(t) || t.surface === "wood") || /\b(bridge|ladder|skinny|boardwalk)\b/.test(text),
      rock: ts.some((t) => /^(bare_)?rock$/.test(t.surface || "")) || /\b(slabs?|rock roll|granite)\b/.test(text),
      road: ts.every((t) => t.highway === "track" || /^(gravel|fine_gravel|compacted|asphalt|paved)$/.test(t.surface || "")),
      hard: lv >= 3 || /\b(double black|pro line|gap|drop)\b/.test(text),
      easy: lv === 1,
      flow: ts.some((t) => t["tf:lift"]) || /\b(flow|jump line|jumps?|berms?)\b/.test(text),
      water: ts.some((t) => t.ford === "yes" || bridge(t)),
    };
  }
  async function match(text, my, aiSeen, aiFrom = Infinity, aiSawFrom = Infinity, revFrom = Infinity, typedTo = Infinity) {   // first trail-name word / first word from the AI / first word from pages with the same picture / first word not typed by the rider
    const tokens = core(words(text));
    const pre = [""];  // pre[i] = tokens[0..i) joined, for quick runs
    tokens.forEach((t, i) => { pre.push(pre[i] + t); });
    const joins = (i, n) => pre[i + n].slice(pre[i].length);
    const tokenSet = new Set(tokens);
    // Where a name is in the words (not other everyday words that nearly spell it).
    const nameIn = (ws) => { const h = findIn(tokens, ws, joins); return h && !(h.d && otherWords(tokens.slice(h.at, h.at + h.n), ws)) ? h : null; };
    // Places first: they say which areas to look in first, and lift trails there.
    const pl = await placeList();
    let found = pl.map((p) => ({ ...p, hit: nameIn(p.ws) })).filter((p) => p.hit);
    const pick = $("pfArea").value;
    const picked = pick ? zonesOf(pick) : [];
    const here = F.regionHere().zones;
    const pickedIds = new Set(picked.map((z) => z.id)), hereIds = new Set(here.map((z) => z.id));

    // A quick check on a trail's longest word before the full run check: most of the ~15,000 names fail it.
    const keyMemo = new Map();
    const keyHit = (w) => {
      if (keyMemo.has(w)) return keyMemo.get(w);
      let ok = tokenSet.has(w);
      if (!ok) for (const t of tokenSet) {
        if ((w.length >= 4 && t.includes(w)) || (w.length >= 5 && Math.abs(t.length - w.length) <= 1 && F.editDist(t, w) <= 1)) { ok = true; break; }
      }
      keyMemo.set(w, ok); return ok;
    };
    // How well the words hold the trail's name (or another of its names), before any place bonus.
    const textScore = (g) => {
      let best = null;
      for (const ws of [g.ws, ...g.alts]) {
        const key = ws.reduce((a, b) => (b.length > a.length ? b : a), "");
        if (key.length < 3 || !keyHit(key)) continue;
        const join = ws.join("");
        if (join.length < 4 || /^\d+$/.test(join)) continue;
        if (ws.length === 1 && GENERIC.has(join)) continue;
        const hit = nameIn(ws);
        if (!hit) continue;
        let s;
        if (ws.length === 1) { if (hit.d) continue; s = join.length >= 8 ? 0.85 : 0.75; }    // one word: only exact
        else s = hit.how === "tag" ? 0.9 : 1 - 0.08 * hit.d;
        if (hit.how === "tag" && ws.length === 1) s -= 0.1;
        if (ws.part) s -= 0.05;
        if (!best || s > best.s) best = { s, hit, ws };
      }
      return best && { g, ...best };
    };
    const lists = new Map();
    const textHits = async (zones) => {
      const out = [];
      await Promise.all(zones.map((z) => zoneNames(z).catch(() => [])));   // download them side by side
      for (const z of zones) {
        if (!lists.has(z.id)) lists.set(z.id, (await zoneNames(z).catch(() => [])).map(textScore).filter(Boolean));
        out.push(...lists.get(z.id));
      }
      return out;
    };
    // A place inside a longer trail name that's in the words isn't a place ("Nelson" in "Half Nelson").
    const inName = (p, hits) => hits.some((h) => h.hit.how === "words" && h.ws.length > p.ws.length && h.s >= 0.9
      && h.hit.at <= p.hit.at && h.hit.at + h.hit.n >= p.hit.at + p.hit.n);
    const zonesFor = (places) => {
      const ids = new Set(places.flatMap((p) => p.zones.map((z) => z.id)));
      return picked.length ? picked : ids.size ? F.zones.filter((z) => ids.has(z.id)) : here;
    };
    let first = zonesFor(found);
    say(`Matching the words with the trail names${first.length <= 3 ? " in " + first.map((z) => z.name.split(" (")[0]).join(", ") : ""}…`, 0.95);
    let raw = await textHits(first);
    if (my !== job) return null;
    if (found.some((p) => inName(p, raw))) {
      found = found.filter((p) => !inName(p, raw));
      const again = zonesFor(found);
      if (again.some((z) => !first.includes(z))) { raw = await textHits(again); if (my !== job) return null; }
      first = again;
    }
    let hinted = new Set(found.flatMap((p) => p.zones.map((z) => z.id)));
    let spots = found.filter((p) => p.c);
    const scored = (list) => list.map((t) => {
      const g = t.g, why = [];
      // A trail's name among the AI's places or landmarks is its guess, not a name read in the picture (2026-10-27: "Lord
      // of the Squirrels" among its places kept that trail above Top of the World, the one in the picture).
      const aiPlace = t.hit.at >= aiSawFrom && t.hit.at < aiFrom;
      // A short one-word name read in the picture or on a page with the same picture, not typed by the rider, is often just
      // an everyday word there. It's listed, but it doesn't make the trail sure, so the rider is still asked where it was
      // (2026-10-28: Echo in Pemberton listed for a Hidden Peak picture, and Mine, Spirit Trail and Game first for a Gouranga
      // Rock Ride one, kept the question away).
      const weak = t.ws.join("").length < 8 && t.ws.length === 1 && t.hit.at >= typedTo && t.hit.at < aiSawFrom;
      let s = aiPlace ? Math.min(t.s, 0.8) : t.s;
      if (g.mtb) s += 0.1;
      if (pickedIds.has(g.zone.id)) s += 0.25;
      else if (hinted.has(g.zone.id)) { s += 0.25; why.push(`in ${found.find((p) => p.zones.some((z) => z.id === g.zone.id)).label}, which it mentions`); }
      else if (hinted.size) s -= 0.15;             // it names other places
      else if (hereIds.has(g.zone.id)) s += 0.05;
      if (spots.some((p) => p.c.distanceTo(g.center) < 8000)) s += 0.1;
      // The same words are also a place it names ("Alice Lake"): weaker as a trail; not a trail at all when only the AI
      // named the place ("Sea to Sky" the region, not the Sea to Sky Trail).
      if (found.some((p) => p.ws.join("") === t.ws.join(""))) s -= aiPlace ? 9 : 0.2;
      const said = tokens.slice(t.hit.at, t.hit.at + t.hit.n).join(" ");
      why.unshift(t.hit.at >= aiFrom ? "AI named it" : t.hit.at >= aiSawFrom ? `AI saw “${said}”` : t.hit.at >= revFrom ? "named on a page with the same picture" : t.hit.how === "tag" || t.ws !== g.ws ? `“${said}” is in the words` : t.hit.d ? `read as “${said}”` : `“${g.name}” is in the words`);
      // Named: the trail's own name is in the words, read in the picture or on a page with the same picture. Only that
      // (or a past confirmed match, or the online check's proof) makes a "Best match": being near the right landmarks or
      // where the AI places the photo fits a whole valley of trails.
      return { g, s, why, said: said.replace(/ /g, ""), aiPlace, weak, named: !aiPlace && !weak };
    }).filter((h) => h.s >= 0.7);
    let hits = scored(raw);
    // Nothing sure in the areas looked at first (and no area picked): look through every region too.
    if (!picked.length && !hits.some((h) => h.s >= STRONG)) {
      say("Looking through every region…", 0.97);
      const rest = await textHits(F.zones.filter((z) => !first.includes(z)));
      if (my !== job) return null;
      raw = raw.concat(rest);
      // A trail name found in another region can hold a "place" too ("Nelson" in Squamish's "Half Nelson").
      if (found.some((p) => inName(p, raw))) {
        found = found.filter((p) => !inName(p, raw));
        hinted = new Set(found.flatMap((p) => p.zones.map((z) => z.id)));
        spots = found.filter((p) => p.c);
      }
      // A short word that's only a trail name somewhere else in Canada is a coincidence, not that trail.
      const firstIds = new Set(first.map((z) => z.id));
      hits = scored(raw).filter((h) => !h.weak || firstIds.has(h.g.zone.id));
    }
    // Landmarks named in the words (or by the AI), or described ("granite wall") in an area it points to: the trails
    // that can see them. A trail found by name and also seeing the landmark goes up; one only seeing it is "Possible".
    const areaZones = new Set([...pickedIds, ...hinted]);
    const named = [], looked = [];
    // A riding area named in the words ("alice lake trails") means the trails there, not a view of it, unless the AI saw
    // that landmark in the picture.
    const areas = found.filter((p) => p.c), aiLm = new Set(aiSeen ? aiSeen.landmarks.map((n) => F.norm(n)) : []);
    (await landmarkList()).forEach((l) => {
      if (areas.some((p) => F.norm(p.label) === F.norm(l.name)) && !aiLm.has(F.norm(l.name))) return;
      if ([l.ws, ...l.akaWs].some((ws) => nameIn(ws))) named.push(l);
      else if (areaZones.size && l.zones.some((id) => areaZones.has(id))) {
        // Described, not named: the landmark whose description fits best ("big granite wall" beats "granite").
        const fit = l.looksWs.filter((ws) => findIn(tokens, ws, joins)).reduce((m, ws) => Math.max(m, ws.join("").length), 0);
        if (fit) looked.push({ l, fit });
      }
    });
    looked.sort((a, b) => b.fit - a.fit);
    const used = [...named.map((l) => ({ l, base: 0.8 })), ...looked.filter((x) => x.fit === looked[0].fit).slice(0, 2).map((x) => ({ l: x.l, base: 0.6 }))].slice(0, 3);
    // A trail named like a landmark it mentions ("The Chief") is weaker as a trail.
    // Same when only the landmark's name matched in a longer trail name ("Stawamus Chief / Sea to Summit").
    // When only the AI named the landmark, it's the landmark, not that trail (which can still join below as a trail near it).
    hits.forEach((h) => { if (named.some((l) => [l.ws, ...l.akaWs].some((ws) => ws.join("") === h.g.ws.join("") || ws.join("") === h.said))) h.s -= h.aiPlace ? 9 : 0.2; });
    hits = hits.filter((h) => h.s > 0);
    const keyOf = (g) => g.ws.join(" ") + "|" + g.zone.id;
    for (const { l, base } of used) {
      say(`Checking which trails can see ${l.name}…`, 0.98);
      const views = await viewers(l);
      if (my !== job) return null;
      for (const v of views) {
        const have = hits.find((h) => keyOf(h.g) === keyOf(v.g));
        const why = `${v.vis ? "sees" : "near"} ${l.name} (${(v.d / 1000).toFixed(1)} km)`;
        if (have) { have.s += v.vis ? 0.15 : 0.05; have.why.push(why); }
        // In the background: a few hundred metres to several km away reads best; right under it, less so.
        else if (v.vis) hits.push({ g: v.g, s: Math.min(STRONG - 0.06, base + 0.1 * (l.water ? Math.min(1, v.angle * 5) : v.d < 500 ? 0.3 : Math.max(0, 1 - v.d / 8000))), why: [why], lm: true });
      }
    }
    // Slabs or bare rock in the picture: trails mapped on bare rock go up (and are looked for around the AI's spot).
    const rockSaid = /\b(slabs?|granite|bare rock|rock face|rock rolls?|rock slabs?)\b/i.test([$("pfCaption").value, $("pfRead").value, ...(aiSeen ? [...aiSeen.terrain, aiSeen.scene] : [])].join(" "));
    const onRock = (g) => [g.tags, ...g.items.map((i) => i.tags)].some((t) => t && /^(bare_)?rock$/.test(t.surface || ""));
    // Where the AI thinks the photo was taken (from the background): the trails around that spot.
    const vp = aiSeen && aiSeen.viewpoint;
    // The area the rider gave: picked (or tapped when asked), or named in their own words or on a page with the same
    // picture (not the AI's guess).
    const namedIds = new Set(found.filter((p) => p.hit.at < aiSawFrom).flatMap((p) => p.zones.map((z) => z.id)));
    const told = picked.length ? picked : namedIds.size <= 3 ? F.zones.filter((z) => namedIds.has(z.id)) : [];
    // The AI's spot stands when a landmark it saw across the picture backs it. From the look of the forest alone it's a
    // guess: 20 to 80 km off for 6 of 11 woods pictures in the 2026-10-26 and 27 accuracy runs (In Deep put on the North
    // Shore, Green Therapy and Out There in Squamish). Such a spot lists the trails around it until the rider says where
    // it was; that area then wins, as it does over a spot more than 20 km outside it.
    const seenFrom = !!(aiSeen && (aiSeen.views || []).length);
    const outside = (p) => Math.min(...told.map(({ bounds: b }) =>
      L.latLng(Math.max(b.getSouth(), Math.min(b.getNorth(), p.lat)), Math.max(b.getWest(), Math.min(b.getEast(), p.lng))).distanceTo(p)));
    const placed = !!(vp && vp.km > 0 && vp.km <= 15) && (!told.length || (seenFrom && outside(L.latLng(vp.lat, vp.lon)) <= 20000));
    if (placed) {
      // The AI's "how far off" is often too small: look a bit wider.
      const R = vpRadius(vp), spot = L.latLng(vp.lat, vp.lon);
      say("Looking at the trails where the AI places the photo…", 0.985);
      // All of them, not only the nearest 150: around Squamish that's 300+ trails within 8 km.
      const { list, b } = await trailsNear([spot], R, 600);
      if (my !== job) return null;
      // How high the AI thinks the camera is (valley floor, forest, alpine): trails that reach about that height go up,
      // ones far above or below it down. With slabs in the picture, the ones on bare rock first: In and Out Burger is 5 km
      // from where the AI put the camera, behind 180 nearer trails. Then the 60 best of them.
      const alt = vp.alt > 0 ? vp.alt : 0;
      if (alt) { await demLoad(b); if (my !== job) return null; }
      const near = list.map((g) => {
        let up = 0, h = null;
        if (alt) {
          const hs = g.pts.map((p) => elev(p[0], p[1])).filter((x) => x != null);
          if (hs.length) { h = hs.reduce((m, x) => (Math.abs(x - alt) < Math.abs(m - alt) ? x : m)); const dz = Math.abs(h - alt); up = dz <= 300 ? 0.08 : dz > 700 ? -0.15 : 0; }
        }
        return { g, up, h, at: 1 - g.d / R, rock: rockSaid && onRock(g) ? 0.15 : 0 };
      }).sort((a, z) => (z.at * 0.15 + z.up + z.rock) - (a.at * 0.15 + a.up + a.rock)).slice(0, 60);
      for (const { g, up, h, at } of near) {
        const why = `where the AI places the photo${vp.where ? " (" + vp.where + ")" : ""}, ${(g.d / 1000).toFixed(1)} km` + (up > 0 ? `, about as high (${Math.round(h)} m)` : "");
        const have = hits.find((x) => keyOf(x.g) === keyOf(g));
        if (have) { have.s += 0.1 + 0.1 * at + up; have.why.push(why); }
        else hits.push({ g, s: 0.7 + 0.15 * at + up, why: [why], lm: true });
      }
      // Pictures riders confirmed around there: their trails join the list (or go up), and the online check then
      // compares those pictures with this one.
      for (const m of await pastMatches()) {
        if (typeof m.lat !== "number" || typeof m.lon !== "number" || !Array.isArray(m.osm_ids) || !m.osm_ids.length) continue;
        const d = spot.distanceTo([m.lat, m.lon]);
        if (d > R) continue;
        const g = pastGroup(m), have = hits.find((h) => keyOf(h.g) === keyOf(g)), why = "a rider confirmed a picture of it near there";
        if (have) { if (!have.why.includes(why)) { have.s += 0.1; have.why.push(why); } have.taught = m.trail_name; }
        else hits.push({ g, s: 0.72 + 0.1 * (1 - d / R), why: [why], lm: true, taught: m.trail_name });
      }
      if (my !== job) return null;
    }
    // In the woods: nothing places the picture (no view the AI knows, no name in the words; at most the AI's guess) but the
    // rider picked the area, or named it (or a page with the same picture did; not the AI's guess). Its trails, best fitting
    // first by what the picture shows that the trail lists know about each one, the ones riders taught with pictures a bit
    // higher: the online check then compares this picture with riders' pictures of them.
    let woods = null;
    if (!placed && told.length && !hits.some((h) => h.named && h.s >= STRONG)) {
      const said = [$("pfCaption").value, ...(aiSeen ? [...aiSeen.terrain, aiSeen.scene] : [])].join(" ").toLowerCase();
      const shows = Object.keys(LOOKS).filter((k) => LOOKS[k].re.test(said));
      const b = told.reduce((a, z) => a.extend(z.bounds), L.latLngBounds(told[0].bounds.getSouthWest(), told[0].bounds.getNorthEast()));
      const c = b.getCenter(), R = c.distanceTo(b.getNorthEast()), where = told.map((z) => z.name.split(" (")[0]).join(", "), toldIds = new Set(told.map((z) => z.id));
      say(`Looking at the trails in ${told.length > 3 ? "the area" : where} for what the picture shows…`, 0.985);
      const list = (await trailsNear([c], R, 6000)).list.filter((g) => toldIds.has(g.zone.id));
      if (my !== job) return null;
      // How high the camera is (the AI's guess), or "alpine" in the picture: the trails at about that height.
      const alt = vp && vp.alt > 0 ? vp.alt : aiSeen && aiSeen.alt > 0 ? aiSeen.alt : 0, up = alt || shows.includes("alpine");
      if (up && told.length <= 3) { await demLoad(b); if (my !== job) return null; }
      // Trails riders taught with pictures: in the woods only those pictures can tell trails apart. They go up a little
      // here, and the online check gets all of them (compareOnline), not only the ones listed first (2026-10-27: Cowboy
      // Town and Glory Hole, both taught, weren't among Squamish's first 8 by looks, so their pictures were never compared).
      const pastIn = (await pastMatches()).filter((m) => typeof m.lat === "number" && b.contains([m.lat, m.lon]) && Array.isArray(m.osm_ids) && m.osm_ids.length);
      const taught = new Map(pastIn.map((m) => [F.norm(m.trail_name), m.trail_name]));
      const fits = list.map((g) => {
        const has = looksOf(g), why = [], like = shows.filter((k) => has[k] && LOOKS[k].gain);
        let s = 0.5 + like.reduce((a, k) => a + LOOKS[k].gain, 0);
        if (like.length) why.push("like the picture: " + like.map((k) => LOOKS[k].like).join(", "));
        if (has.road && !shows.includes("road")) s -= 0.1;         // a gravel road, and the picture shows a trail
        if (has.easy && shows.includes("hard")) s -= 0.08;
        if (up && told.length <= 3) {
          const hs = g.pts.map((p) => elev(p[0], p[1])).filter((x) => x != null);
          if (hs.length) {
            const top = Math.max(...hs), h = alt ? hs.reduce((m, x) => (Math.abs(x - alt) < Math.abs(m - alt) ? x : m)) : top;
            if (alt) { const dz = Math.abs(h - alt); s += dz <= 300 ? 0.08 : dz > 700 ? -0.15 : 0; if (dz <= 300) why.push(`about as high (${Math.round(h)} m)`); }
            else if (top >= 1400) { s += 0.12; why.push("up in the alpine like the picture"); }
            else if (top < 900) s -= 0.1;
          }
        }
        const t = taught.get(F.norm(g.name)) || "";   // the name its pictures are saved under
        if (t) { s += 0.15; why.push("riders' pictures of it to compare"); }
        return { g, s, why, n: g.items.length, t };
      });
      // A taught trail the lists don't have as a riding trail there joins as it was taught.
      for (const m of pastIn) {
        const g = pastGroup(m);
        if (toldIds.has(g.zone.id) && !fits.some((f) => F.norm(f.g.name) === F.norm(g.name))) fits.push({ g, s: 0.65, why: ["riders' pictures of it to compare"], n: 1, t: m.trail_name });
      }
      fits.sort((a, z) => z.s - a.s || z.n - a.n);
      for (const { g, s, why, t } of [...fits.slice(0, 40), ...fits.slice(40).filter((f) => f.t)]) {
        const have = hits.find((h) => keyOf(h.g) === keyOf(g));
        if (have) { have.s += s - 0.4; have.why.push(...why); have.woods = true; have.taught = t; }
        else hits.push({ g, s, why, lm: true, woods: true, taught: t });
      }
      woods = { c: [c.lat, c.lng], km: Math.round(R / 100) / 10, where, shows };
    }
    // The skyline: mountains against the sky in the picture, compared with the skyline the terrain shows from each trail
    // around where the AI places it (or in the area the rider gave). Measured 2026-12-17 on 196 geotagged mountain photos:
    // the best fit was within 1 km of the real spot for about 1 in 20, and no score told the right ones apart. So it is a
    // hint only: a small lift for listed trails where it fits best, and the few right at the best fit join at the bottom.
    // It never places the picture or keeps the "Where was it taken?" question away (the old version did both, and pushed
    // wrong ridges up).
    const sky = await skylineSpot(my, vp, told, outside);
    if (my !== job) return null;
    if (sky) {
      for (const h of hits) {
        const fit = sky.fits.get(keyOf(h.g));
        if (fit == null || fit > sky.score * 1.3 + 0.02) continue;
        h.s += 0.08; h.sky = true;
        h.why.push("the mountain skyline in the picture may fit the view from it (estimate from terrain heights)");
      }
      // The trails right where it fits best join low down, so the online check can look at them (a Cream Puff picture
      // on 2026-12-18 fit 0.5 km from the trail, which nothing else had listed).
      for (const g of (await trailsNear([sky.at], 500, 6)).list) {
        if (hits.some((h) => keyOf(h.g) === keyOf(g))) continue;
        hits.push({ g, s: 0.6, sky: true, why: ["the mountain skyline in the picture may fit the view from it (estimate from terrain heights)"] });
      }
      if (my !== job) return null;
    }
    // The trails in a riding area named in the words.
    for (const p of areas.slice(0, 2)) {
      const { list } = await trailsNear([p.c], AREA_M);
      if (my !== job) return null;
      for (const g of list.slice(0, 30)) {
        const why = `in the ${p.label} riding area (${(g.d / 1000).toFixed(1)} km)`, have = hits.find((h) => keyOf(h.g) === keyOf(g));
        if (have) { if (!have.why.includes(why)) { have.s += 0.05; have.why.push(why); } }
        else hits.push({ g, s: 0.55 + 0.15 * (1 - g.d / AREA_M), why: [why], lm: true });
      }
    }
    // The AI's own guesses (and the trail names it read): one already listed goes up a little; one that isn't joins the
    // list when a trail by that name is near where it places the photo (or in the areas looked at), so the online check
    // looks at it too. Names are compared loosely: "In-N-Out Burger" is "In and Out Burger".
    if (aiSeen) {
      const asked = [...new Set([...aiSeen.trail_names, ...aiSeen.guesses.map((g) => g.trail)].map(loose))].filter((k) => k.length >= 4 && !/^\d+$/.test(k));
      const isGuess = (g) => { const k = loose(g.name); return asked.some((a) => a === k || (a.length >= 8 && Math.abs(a.length - k.length) <= 1 && F.editDist(a, k) <= 1)); };
      hits.forEach((h) => { if (isGuess(h.g)) { h.guess = true; if (!h.why.includes("AI named it")) { h.s += 0.1; h.why.push("AI thinks so too"); } } });
      if (asked.length) {
        const spot = placed ? L.latLng(vp.lat, vp.lon) : null;
        const zs = [...new Set([...(spot ? F.zones.filter((z) => z.bounds.pad(0.25).contains(spot)) : []), ...first])].slice(0, 8);
        for (const z of zs) for (const g of await zoneNames(z).catch(() => [])) {
          if (!isGuess(g) || hits.some((h) => keyOf(h.g) === keyOf(g))) continue;
          const d = spot ? spot.distanceTo(g.center) : null;
          if (d != null && d > 25000) continue;     // far from where it places the photo: that guess doesn't fit
          hits.push({ g, s: 0.8 + (d != null && d < vpRadius(vp) ? 0.1 : 0), guess: true,
            why: [`the AI's guess${d != null ? ` (${(d / 1000).toFixed(1)} km from where it places the photo)` : ""}`] });
        }
        if (my !== job) return null;
      }
    }
    if (rockSaid) hits.forEach((h) => { if (onRock(h.g) && !h.woods) { h.s += 0.15; h.why.push("mapped on bare rock"); } });
    // Past confirmed matches with similar words (supabase/trail-matches.sql) lift their trail.
    const rare = new Set(tokens.filter((t) => t.length >= 4 && !GENERIC.has(t)));
    const placey = new Set([...found.flatMap((p) => p.ws), ...(await landmarkList()).flatMap((l) => [...l.ws, ...l.akaWs.flat()])]);
    // A plain or nearly plain picture has a fingerprint like any other plain one: not used.
    const picHash = file && media && media.hash && Math.abs(hamming(media.hash, "0".repeat(16)) - 32) <= 24 ? media.hash : null;
    // The same picture (or nearly) was confirmed before: that trail. The function compares the fingerprints (the site
    // can't read them).
    for (const m of picHash ? await samePicture(picHash) : []) {
      if (!Array.isArray(m.osm_ids) || !m.osm_ids.length) continue;
      const g = pastGroup(m);
      const have = hits.find((h) => keyOf(h.g) === keyOf(g)), why = "same picture as one confirmed before";
      if (have) { if (!have.why.includes(why)) { have.s = Math.max(have.s, STRONG + 0.15) + 0.1; have.why.unshift(why); have.past = true; } }
      else hits.push({ g, s: STRONG + 0.25, why: [why], past: true });
    }
    for (const m of rare.size >= 2 ? await pastMatches() : []) {
      const ws = (m.words || "").split(" ").filter((w) => w && !GENERIC.has(w)), both = ws.filter((w) => rare.has(w)), shared = both.length;
      if (shared < 2 || shared / Math.min(ws.length, rare.size) < 0.3) continue;
      const onlyPlaces = both.every((w) => placey.has(w));
      const g = pastGroup(m);
      const have = hits.find((h) => keyOf(h.g) === keyOf(g));
      // Sharing only place or landmark names ("squamish", "howe sound") says nothing: every photo there shares them.
      if (onlyPlaces) continue;
      if (have) { if (!have.past) { have.s += 0.2; have.past = true; have.why.push("picked for similar words before"); } }
      else hits.push({ g, s: 0.85, why: ["picked for similar words before"], past: true });
    }
    // One row per trail name and area; the best first.
    hits.sort((a, b) => b.s - a.s || map.getCenter().distanceTo(a.g.center) - map.getCenter().distanceTo(b.g.center));
    const seen = new Set(), rows = [];
    for (const h of hits) {
      const key = h.g.ws.join(" ") + "|" + h.g.zone.id;
      if (seen.has(key)) continue;
      seen.add(key); rows.push(h);
      if (rows.length >= 8) break;
    }
    // Up to 2 of the AI's guesses that didn't make it take the last places, so the online check looks at them too.
    for (const h of hits.filter((h) => h.guess)) {
      const key = h.g.ws.join(" ") + "|" + h.g.zone.id;
      if (seen.has(key) || rows.filter((r) => r.guess).length >= 2) continue;
      seen.add(key);
      let out = rows.length - 1;
      while (out >= 0 && rows[out].guess) out--;
      if (rows.length >= 8 && out >= 0) rows.splice(out, 1);
      rows.push(h);
    }
    // The next 30 trails go to the online check by name: it can say the picture is one of them from what it knows. Every
    // trail with riders' pictures too, however far down (2026-12-23: Out There's picture was compared in 3 of 41 test runs).
    const more = [];
    for (const h of hits) {
      if (more.length >= 30 && !h.taught) continue;
      const key = h.g.ws.join(" ") + "|" + h.g.zone.id;
      if (!seen.has(key)) { seen.add(key); more.push(h); }
    }
    const top = rows.length ? rows[0].s : 0;
    return {
      woods,
      spot: placed ? vp : null,
      // Nothing places it, or only the AI's guess, and no area picked or named: the rider is asked where it was (then it's
      // looked at as in the woods).
      askArea: !told.length && (!placed || !seenFrom) && !hits.some((h) => (h.named || h.past) && h.s >= STRONG) ? (placed ? "guess" : "none") : "",
      places: [...new Set(found.map((p) => p.label))],
      more: more.map((h) => ({ ...rowOf(h, h.lm && !h.woods ? "landmark" : aiSeen ? "mixed" : "words"), sure: !!(h.named || h.past), conf: "Possible", taught: h.taught || "" })),
      rows: rows.map((h, i) => {
        const sure = !!(h.named || h.past), best = i === 0 && sure && h.s >= STRONG && (rows.length === 1 || rows[1].s <= h.s - 0.049);
        return { ...rowOf(h, h.lm && !h.woods ? "landmark" : aiSeen ? "mixed" : "words"), sure, best, conf: best ? "Best match" : h.s >= top - 0.05 && h.s >= STRONG ? "Likely" : "Possible", taught: h.taught || "" };
      }),
    };
  }
  // Where the picture's skyline fits the terrain best (skyline.js), among the trails around where the AI places it, or in
  // the area the rider gave. Only a clear fit counts: much better than most spots looked at, and close in degrees. null
  // otherwise (no skyline in the picture, no tiles, or nothing stands out).
  async function skylineSpot(my, vp, told, outside) {
    const S = window.tfSkyline, why = (w) => { if (TEST) skyDiag = { why: w }; return null; };
    if (!S || !S.place || !media || !media.sky) return null;
    let c = null, R = 0;
    if (vp && vp.km > 0 && vp.km <= 40 && (!told.length || outside(L.latLng(vp.lat, vp.lon)) <= 20000)) { c = L.latLng(vp.lat, vp.lon); R = vpRadius(vp); }
    else if (told.length && told.length <= 3) {
      const b = told.reduce((a, z) => a.extend(z.bounds), L.latLngBounds(told[0].bounds.getSouthWest(), told[0].bounds.getNorthEast()));
      c = b.getCenter(); R = Math.min(20000, c.distanceTo(b.getNorthEast()));
    }
    if (!c) return why("no area to look in");
    say("Matching the mountain skyline in the picture with the terrain…", 0.986);
    const { list } = await trailsNear([c], R, 3000);
    if (my !== job) return null;
    if (!list.length) return why("no trails there");
    // A point every 150 m or so along each trail, keyed by its trail; at most about 2500 (a few seconds on a phone).
    let pts = [];
    for (const g of list) for (const ge of g.geoms) {
      let last = null;
      for (const p of ge) {
        if (last && L.latLng(last).distanceTo(p) < 150) continue;
        last = p;
        if (c.distanceTo(p) <= R) pts.push({ lat: p[0], lon: p[1], k: g.ws.join(" ") + "|" + g.zone.id, zone: g.zone.name.split(" (")[0] });
      }
    }
    if (pts.length > 2500) { const k = pts.length / 2500; pts = pts.filter((_, i) => Math.floor(i / k) !== Math.floor((i - 1) / k)); }
    let res = null;
    try { res = await S.place(media.sky, pts, (f) => { if (my === job) say("Matching the mountain skyline in the picture with the terrain…", 0.986 + 0.01 * f); }); } catch { res = null; }
    if (my !== job) return null;
    if (!res || res.length < 20) return why(res ? "too few trail spots" : "no terrain heights");
    const best = res[0], scores = res.map((r) => r.score).sort((a, b) => a - b), med = scores[scores.length >> 1];
    if (TEST) skyDiag = { n: pts.length, score: +best.score.toFixed(3), rms: +best.rms.toFixed(2), med: +med.toFixed(3), at: [best.lat, best.lon], fov: best.fov, head: best.head };
    // Tried 2026-11-19: the right spot fit within 0.3 degrees (a real picture and one drawn from the terrain); the same
    // picture mirrored, or looked for in Squamish, best fit at 0.8 to 1 degree. Those must not count.
    if (!best.fine || best.rms > 0.5 || best.score > 0.25 * med) return null;
    if (TEST) skyDiag.used = true;
    const fits = new Map();
    for (const r of res) if (r.fine && !fits.has(r.k)) fits.set(r.k, r.score);
    if (TEST) skyDiag.fits = [...fits].slice(0, 12).map(([k, v]) => [k.split("|")[0], +v.toFixed(3)]);
    return { at: L.latLng(best.lat, best.lon), h: best.h, score: best.score, fits, where: best.zone };
  }
  // A trail group from a confirmed match (trail_matches row).
  // Older matches found by GPS saved the area's name, not its id: both lead to the same zone (so the trail isn't listed twice).
  function pastGroup(m) {
    const named = (z) => z.name === m.zone || z.name.split(" (")[0] === m.zone;
    const zone = F.zoneById(m.zone) || F.zones.find(named) || (typeof m.lat === "number" && F.zones.find((z) => z.bounds.contains([m.lat, m.lon]))) || { id: m.zone || "?", name: m.zone || "" };
    return { name: m.trail_name, type: m.osm_type === "relation" ? "r" : "w", ws: core(words(m.trail_name)), alts: [], tags: { name: m.trail_name }, zone, center: L.latLng(m.lat || 0, m.lon || 0),
      items: m.osm_ids.map((id) => ({ t: m.osm_type === "relation" ? "r" : "w", id, c: [m.lat, m.lon], tags: {} })) };
  }
  // A list row for a found trail group (h: { g, s, why }).
  function rowOf(h, method) {
    const g = h.g, fg = { name: g.name, type: g.type, kind: F.kindOf(g.tags, g.type === "r"), tags: g.tags, zone: g.zone.name.split(" (")[0], center: g.center, items: g.items };
    return { name: g.name, tags: g.tags, s: h.s, kind: fg.kind, why: h.why, meta: [fg.kind, fg.zone, ...h.why].filter(Boolean).join(" · "), open: () => F.show(fg), zone: fg.zone,
      save: { name: g.name, type: g.type === "r" ? "relation" : "way", ids: g.items.map((i) => i.id).slice(0, 60), zone: g.zone.id, c: [g.center.lat, g.center.lng], method } };
  }

  // ---------- landmarks and what can see them ----------
  let landmarks = null;
  const WATER = /\b(lake|inlet|sound|river|strait|arm|canyon|valley|falls|skyline|island)\b/i;
  function landmarkList() {
    if (!landmarks) landmarks = F.nightly("landmarks.json").then((f) => ((f && f.items) || []).map((l) => {
      const c = L.latLng(l.c);
      // A long lake or sound has several spots along it (pts); a peak has one.
      const pts = (l.pts && l.pts.length ? l.pts : [l.c]).map((p) => L.latLng(p));
      return { ...l, pts, ws: core(words(l.name)), akaWs: l.aka.map((a) => core(words(a))).filter((w) => w.join("").length >= 4), looksWs: l.looks.map((a) => core(words(a))),
        zones: F.zones.filter((z) => pts.some((q) => z.bounds.pad(0.3).contains(q)) || z.bounds.pad(0.3).contains(c)).map((z) => z.id), water: WATER.test(l.name) };
    })).catch(() => []);
    return landmarks;
  }
  // Elevation tiles (Terrarium, about 50 m a pixel at zoom 11), kept for the visit.
  const DEM_Z = 11, demTiles = new Map();
  const tileOf = (lat, lon) => {
    const n = 2 ** DEM_Z, r = lat * Math.PI / 180;
    return [(lon + 180) / 360 * n, (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n];
  };
  function demTile(x, y) {
    const k = x + "/" + y;
    if (!demTiles.has(k)) demTiles.set(k, new Promise((res) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        const c = document.createElement("canvas"); c.width = c.height = 256;
        const g = c.getContext("2d"); g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, 256, 256).data, h = new Float32Array(256 * 256);
        for (let i = 0; i < h.length; i++) h[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
        c.width = c.height = 0;
        demTiles.set(k, h); res(h);
      };
      img.onerror = () => { demTiles.set(k, null); res(null); };
      img.src = DEM(DEM_Z, x, y);
    }));
    return demTiles.get(k);
  }
  async function demLoad(b) {
    const [x0, y0] = tileOf(b.getNorth(), b.getWest()), [x1, y1] = tileOf(b.getSouth(), b.getEast()), jobs = [];
    for (let x = Math.floor(x0); x <= Math.floor(x1); x++) for (let y = Math.floor(y0); y <= Math.floor(y1); y++) jobs.push(demTile(x, y));
    await Promise.all(jobs);
  }
  function elev(lat, lon) {
    const [fx, fy] = tileOf(lat, lon), x = Math.floor(fx), y = Math.floor(fy), h = demTiles.get(x + "/" + y);
    if (!h || h instanceof Promise) return null;
    return h[Math.min(255, Math.floor((fy - y) * 256)) * 256 + Math.min(255, Math.floor((fx - x) * 256))];
  }
  // The top of a mountain: the highest pixel within about 1 km of its spot (the name's spot is often at its foot).
  function summit(c, water) {
    if (water) { const h = elev(c[0], c[1]); return h == null ? null : [c[0], c[1], h + 2]; }
    let best = null;
    for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) {
      const lat = c[0] + i * 0.0018, lon = c[1] + j * 0.0028, h = elev(lat, lon);
      if (h != null && (!best || h > best[2])) best = [lat, lon, h];
    }
    return best;
  }
  // Line of sight from a rider (2 m up) at p to the top, over the elevation tiles, with the earth's curve. The last
  // 250 m before the top don't count: seeing the upper part of a big rock or peak is seeing it.
  function sees(p, top) {
    const h0 = elev(p[0], p[1]);
    if (h0 == null) return false;
    const D = L.latLng(p).distanceTo([top[0], top[1]]);
    if (D < 300) return true;
    const a = h0 + 2, n = Math.min(160, Math.ceil(D / 60));
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (D * (1 - t) < 250) break;
      const h = elev(p[0] + (top[0] - p[0]) * t, p[1] + (top[1] - p[1]) * t);
      if (h == null) continue;
      const bulge = (D * t) * (D * (1 - t)) / (2 * 6371000 * 1.13);
      if (h + bulge > a + (top[2] - a) * t + 1) return false;
    }
    return true;
  }
  // The named MTB trails within SEE_M of a landmark (of any of its spots), and whether any of their points can see it.
  // Peaks: nearest first. Water (a sound, a lake): the trails looking down on it most steeply first, as a "view over
  // the water" photo is taken from high above it, not from the shore.
  // The named MTB trails within R metres of any of the spots, nearest first (d: metres from the nearest spot).
  async function trailsNear(spots, R, max = 150) {
    let b = L.latLngBounds(spots);
    b = L.latLngBounds(b.getSouthWest().toBounds(2 * R).getSouthWest(), b.getNorthEast().toBounds(2 * R).getNorthEast());
    const zones = F.zones.filter((z) => z.bounds.intersects(b));
    const lists = await Promise.all(zones.map((z) => F.mtbWays(z).catch(() => null)));
    const groups = new Map();
    lists.forEach((list, i) => (list || []).forEach((w) => {
      const name = w.tags.name || w.tags["mtb:name"];
      if (!name || w.geom.length < 2) return;
      const mid = w.geom[w.geom.length >> 1], d = Math.min(...spots.map((q) => q.distanceTo(mid)));
      if (d > R) return;
      const z = zones[i], key = F.norm(name) + "|" + z.id;
      let g = groups.get(key);
      if (!g) groups.set(key, (g = { name, type: "w", ws: core(words(name)), alts: [], items: [], tags: w.tags, zone: z, pts: [], d, mtb: true, geoms: [] }));
      g.items.push({ t: "w", id: w.id, c: mid, tags: w.tags });
      g.geoms.push(w.geom);
      g.pts.push(w.geom[0], mid, w.geom[w.geom.length - 1]);
      if (d < g.d) g.d = d;
    }));
    const list = [...groups.values()].sort((a, b) => a.d - b.d).slice(0, max);
    list.forEach((g) => { g.center = L.latLng(g.items[0].c); });
    return { list, b };
  }
  async function viewers(l) {
    const spots = l.pts || [L.latLng(l.c)];
    const { list, b } = await trailsNear(spots, SEE_M);
    if (!list.length) return [];
    await demLoad(b);
    const tops = spots.map((q) => summit([q.lat, q.lng], l.water)).filter(Boolean);
    let shownVis = 0;
    const out = list.map((g) => {
      let vis = false, angle = 0;
      for (const p of g.pts.slice(0, 12)) for (const top of tops) {
        if (!sees(p, top)) continue;
        vis = true;
        const h = elev(p[0], p[1]), D = L.latLng(p).distanceTo([top[0], top[1]]);
        if (h != null && D > 0) angle = Math.max(angle, (h - top[2]) / D);
      }
      return { g, d: g.d, vis, angle };
    });
    if (l.water) out.sort((a, b) => (b.vis - a.vis) || (b.angle - a.angle));
    return out.filter((v) => !v.vis || shownVis++ < 8);   // the 8 best that see it (and all, to lift name matches)
  }

  // ---------- past confirmed matches, and saving a new one (supabase/trail-matches.sql) ----------
  let past = null;
  function pastMatches() {
    const acct = window.tfAccount;
    if (!acct || !acct.enabled) return Promise.resolve([]);
    if (!past) past = acct.load().then(() => acct.client ? acct.client.from("trail_matches").select("id, trail_name, osm_type, osm_ids, zone, lat, lon, words")
      .order("id", { ascending: false }).limit(500) : { data: [] }).then(({ data, error }) => (error ? [] : (data || []).filter((m) => !skipIds.includes(m.id)))).then(publicOnly).catch(() => []);
    return past;
  }
  // The public map never names a hidden trail (index.html pubSecret, alex 2026-11-03): a picture confirmed on one, a
  // rider's or one taught from a video, doesn't bring it into the list either. Only trails in the area's name list stay.
  async function publicOnly(ms) {
    if (!window.tfPub || !ms.length) return ms;
    const names = new Map();
    for (const m of ms) {
      const z = pastGroup(m).zone;
      if (!names.has(z.id)) names.set(z.id, F.zoneById(z.id) ? zoneNames(z).then((gs) => new Set(gs.map((g) => F.norm(g.name)))).catch(() => new Set()) : Promise.resolve(new Set()));
    }
    const ok = new Map(await Promise.all([...names].map(async ([id, p]) => [id, await p])));
    return ms.filter((m) => ok.get(pastGroup(m).zone.id).has(F.norm(m.trail_name)));
  }
  async function samePicture(hash) {
    const acct = window.tfAccount;
    if (!acct || !acct.enabled || TEST) return [];   // the test's own photo would always match itself
    try {
      await acct.load();
      if (!acct.client) return [];
      const { data, error } = await acct.client.functions.invoke(AI_FN, { timeout: 8000, body: { mode: "same", hash } });
      return !error && data && Array.isArray(data.same) ? await publicOnly(data.same) : [];
    } catch { return []; }
  }
  async function ensureMedia() {
    if (media || !file) return media;
    try {
      const cs = isVideo(file) ? (await videoFrames(thumbUrl, job)).slice(0, 1) : [await imageCanvas(thumbUrl)];
      if (cs.length) media = { jpegs: cs.map(jpeg), hash: dhash(cs[0]) };
      cs.forEach((c) => { c.width = c.height = 0; });
    } catch {}
    return media;
  }
  async function saveMatch(r) {
    const acct = window.tfAccount, sv = r.save;
    if (!sv || !acct || !acct.enabled) return false;
    await acct.load();
    if (!acct.client) return false;
    const m = await ensureMedia();
    // This picture already saved for this trail (a second "Yes" on it): nothing new to learn, so it isn't saved twice.
    if (m && m.hash && (await samePicture(m.hash)).some((x) => F.norm(x.trail_name) === F.norm(sv.name) && x.zone === sv.zone)) return true;
    const keep = sv.method === "gps" ? [] : [...new Set(core(words(lastText)).filter((t) => t.length >= 4 && !GENERIC.has(t)))].slice(0, 40);
    const done = await keepPicture(acct.client, sv, m, keep, { hash: m && m.hash, read: $("pfRead").value.slice(0, 2000), said: $("pfCaption").value.slice(0, 800), area: $("pfArea").value,
      gps: gpsSpot, here: gpsYou || undefined, conf: r.conf, video: !!(file && isVideo(file)),
      ai: ai ? { scene: ai.scene, landmarks: ai.landmarks, places: ai.places, trail_names: ai.trail_names, terrain: ai.terrain, guesses: ai.guesses } : null,
      first: shown.length ? shown[0].name : null });
    return !done.error;
  }
  // A confirmed picture: its small copy in the private bucket and its row (supabase/trail-matches.sql). needPhoto: no row
  // without the picture (a taught photo is only worth its picture).
  async function keepPicture(client, sv, m, keep, details, needPhoto = false) {
    let photo = null;
    if (m && m.jpegs[0]) {
      const bin = atob(m.jpegs[0]), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const path = `${new Date().toISOString().slice(0, 7)}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.jpg`;
      const { error } = await client.storage.from("trail-match-photos").upload(path, new Blob([bytes], { type: "image/jpeg" }), { contentType: "image/jpeg", upsert: false });
      if (!error) photo = path;
      else if (needPhoto) return { error };
    }
    const { error } = await client.from("trail_matches").insert({
      trail_name: sv.name.slice(0, 120), osm_type: sv.type, osm_ids: sv.ids, zone: sv.zone ? String(sv.zone).slice(0, 60) : null,
      lat: sv.c ? +sv.c[0] : null, lon: sv.c ? +sv.c[1] : null, words: keep.join(" ").slice(0, 600), method: sv.method, photo, details,
    });
    if (!error) past = null;   // read again next time, with this one
    return { error };
  }

  // ---------- results ----------
  let shown = [];
  const tagOf = (n) => F.norm(n).replace(/ /g, "");
  function links(r) {
    const q = encodeURIComponent(`${r.name} ${r.zone || ""} mtb`.replace(/\s+/g, " ").trim());
    return `<div class="pv" aria-label="Videos and photos of ${esc(r.name)}"><a href="https://www.youtube.com/results?search_query=${q}" target="_blank" rel="noopener">▶ YouTube</a>` +
      `<a href="https://www.instagram.com/explore/tags/${encodeURIComponent(tagOf(r.name))}/" target="_blank" rel="noopener">Instagram</a>` +
      `<a href="https://www.google.com/search?tbm=isch&q=${q}" target="_blank" rel="noopener">Photos</a></div>`;
  }
  // What the online check said about this trail, with the found photo that looks like the same place.
  function online(k) {
    const pic = k.photo && /^https:/.test(k.photo.img) ? `<a href="${esc(k.photo.page)}" target="_blank" rel="noopener" title="${esc(k.photo.title)}"><img src="${esc(k.photo.img)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"></a>` : "";
    return `<div class="pw">${pic}<span>Online (${Math.round(k.fit * 100)}% ${k.close ? "close" : "fit"}): ${esc(k.why)}${k.proof ? ` · lines up: ${esc(k.proof)}` : ""}` +
      `${k.confirmed && k.fit > 0.6 ? " · same place as a picture a rider confirmed" : ""}</span></div>`;
  }
  function show(rows, note) {
    shown = rows;
    $("pfRes").classList.remove("first");
    testDone(rows);
    $("pfFix").hidden = !(file || rows.length);
    $("pfRes").innerHTML = rows.map((r, n) => `<li tabindex="0" data-n="${n}" class="${r.best ? "best" : ""}"><span class="bar"></span>
      <div><div class="pn">${esc(r.name)} ${r.tags ? F.diffBadge(r.tags) : ""}</div><div class="pm">${esc(r.meta)}</div>${r.web ? online(r.web) : ""}${r.name !== "Unnamed trail" ? links(r) : ""}</div><span class="pc">${esc(r.conf)}</span></li>`).join("");
    $("pfNote").textContent = note || "";
  }
  // After a pick: "Is this the trail in your picture?" Yes saves it quietly; No brings the list back.
  let asking = null, askTimer = 0;
  function showAsk(r) {
    asking = r; clearTimeout(askTimer);
    ask.innerHTML = `<span>Is <b>${esc(r.name)}</b> the trail in your picture?</span><button type="button" class="btn primary" data-a="yes">Yes, that's it</button>` +
      `<button type="button" class="btn" data-a="no">No, show the list</button><button type="button" class="btn" data-a="unsure">Not sure</button><button type="button" class="btn" data-a="x" aria-label="Close">✕</button>`;
    ask.hidden = false;
  }
  ask.addEventListener("click", (e) => {
    const a = e.target.closest("[data-a]"), r = asking;
    if (!a || !r) return;
    asking = null;
    if (a.dataset.a === "yes") {
      ask.innerHTML = "<span>Thanks! It will help the next searches.</span>";
      saveMatch(r).catch(() => false);
      askTimer = setTimeout(() => { ask.hidden = true; }, 2500);
    } else if (a.dataset.a === "unsure") {
      // Nothing saved: only a sure Yes teaches later searches.
      ask.innerHTML = "<span>OK, nothing saved. The YouTube and Photos links in the list help compare.</span>";
      askTimer = setTimeout(() => { ask.hidden = true; }, 3500);
    } else {
      ask.hidden = true;
      if (a.dataset.a === "no") open();
    }
  });
  // "Not in the list?": the rider names the trail. It's saved like a "Yes" (with the same small copy of the picture), so
  // the next searches learn from it: the same picture finds it at once, pictures taken near it are compared with this one,
  // and the accuracy test gets it as a test picture (alex, 2026-10-24: "Can we learn every time from our research").
  let fixJob = 0, fixT = 0, fixHits = [], fixRow = null;
  async function fixFind() {
    const my = ++fixJob, q = F.norm($("pfFixQ").value), out = $("pfFixList");
    fixRow = null;
    if (q.length < 3) { out.innerHTML = ""; return; }
    const vp = ai && ai.viewpoint, from = vp ? L.latLng(vp.lat, vp.lon) : gpsSpot ? L.latLng(gpsSpot) : map.getCenter();
    const zones = [...F.zones].sort((a, b) => a.bounds.getCenter().distanceTo(from) - b.bounds.getCenter().distanceTo(from));
    const hits = [];
    // The nearest areas first; the others only when none of those has a trail by that name.
    for (const batch of [zones.slice(0, 6), zones.slice(6)]) {
      const lists = await Promise.all(batch.map((z) => zoneNames(z).catch(() => [])));
      if (my !== fixJob) return;
      lists.flat().forEach((g) => { const at = F.norm(g.name).indexOf(q); if (at >= 0) hits.push({ g, at, d: from.distanceTo(g.center) }); });
      if (hits.length) break;
    }
    const seen = new Set();
    fixHits = hits.sort((a, b) => (a.at > 0) - (b.at > 0) || a.d - b.d).filter((h) => { const k = h.g.name + "|" + h.g.zone.id; return !seen.has(k) && seen.add(k); }).slice(0, 6);
    out.innerHTML = fixHits.length ? fixHits.map((h, n) => `<li tabindex="0" data-n="${n}"><span class="bar"></span><div><div class="pn">${esc(h.g.name)} ${F.diffBadge(h.g.tags)}</div>` +
      `<div class="pm">${esc([F.kindOf(h.g.tags, h.g.type === "r"), h.g.zone.name.split(" (")[0], vp ? `${(h.d / 1000).toFixed(1)} km from where the AI places the picture` : ""].filter(Boolean).join(" · "))}</div></div>` +
      `<span class="pc">This one</span></li>`).join("")
      : `<li class="pf-ok"><div class="pm">No trail by that name. Try part of the name, or another spelling.</div></li>`;
  }
  async function fixPick(e) {
    const b = e.target.closest("[data-f]"), out = $("pfFixList");
    if (b) {
      const r = fixRow;
      if (!r || b.dataset.f === "no") { fixFind(); return; }
      if (b.dataset.f === "map") { close(); r.open(); return; }
      b.disabled = true;
      const ok = await saveMatch(r).catch(() => false);
      out.innerHTML = `<li class="pf-ok"><div>${ok ? `Saved: <b>${esc(r.name)}</b>. From now on this picture finds it, and pictures taken near it are compared with this one.`
        : "It couldn't be saved just now (no connection?). Try again in a moment."}</div><div class="pf-go"><button type="button" class="btn" data-f="map">Show it on the map</button></div></li>`;
      return;
    }
    const li = e.target.closest("li[data-n]"), h = li && fixHits[+li.dataset.n];
    if (!h) return;
    fixRow = { ...rowOf({ g: h.g, s: 0, why: ["you named it"] }, "words"), conf: "Named by you" };
    out.innerHTML = `<li class="pf-ok"><div>Save <b>${esc(h.g.name)}</b> (${esc(h.g.zone.name.split(" (")[0])}) as the trail in this picture?</div>` +
      `<div class="pf-go"><button type="button" class="btn primary" data-f="yes">Yes, save it</button><button type="button" class="btn" data-f="no">Cancel</button></div></li>`;
  }
  $("pfFixQ").addEventListener("input", () => { clearTimeout(fixT); fixT = setTimeout(fixFind, 200); });
  $("pfFixList").addEventListener("click", fixPick);
  $("pfFixList").addEventListener("keydown", (e) => { if (e.target.matches("li[data-n]") && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); fixPick(e); } });

  const pickRow = (li) => { const r = li && shown[+li.dataset.n]; if (r) { close(); r.open(); if (r.save) showAsk(r); } };
  $("pfRes").addEventListener("click", (e) => { if (!e.target.closest("a")) pickRow(e.target.closest("li")); });
  $("pfRes").addEventListener("keydown", (e) => { if (e.target.matches("li") && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); pickRow(e.target); } });
})();
