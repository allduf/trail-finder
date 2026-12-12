// Same information twice on one screen (alex 2026-12-12: "we see avalache twice", "we should never see the same info
// twice at the same time in a screen"). Skiing's Touring panel showed Avalanche Canada's three band ratings in a small
// box at the top and again in the full Avalanche card below it. This reads the screen after each phone step (and each
// computer step) and lists every block of text that is shown twice at once: the same words in two places that are not
// one inside the other, in the panel, sheet, card or bar the person sees (a part of the panel they scroll to counts, a
// panel covered by a sheet doesn't). The map's own drawing (names, pins, popups on the map) is left out.
//
// Short words that repeat on purpose ("Route", "More", a day name, a type such as "Trailhead parking") are too short to
// count: a block needs MIN letters and WORDS words. Buttons and switches are controls, not information: a short name on
// a control and the same name elsewhere (a Layers switch and the list it opens) is left out. Rows of one list (cards made from
// the same pattern, each with its own name) can share a short label ("Heli-skiing", "Loam not available"), but a
// sentence of ROW_WORDS words or more printed on every row is the same information again ("Avalanche ratings: the same
// forecast area as at the top." on each backcountry area, 2026-12-12): say it once above the list instead.
// A real exception is marked with data-same-ok on the element.

export const DOUBLES_ARGS = { min: 16, words: 4, max: 400, rowWords: 8 };

// Runs in the page: returns a list of problems (plain sentences, at most a few).
export function doubleProblems({ min, words, max, rowWords }) {
  const vw = innerWidth, vh = innerHeight;
  const MAP = ".leaflet-pane, .leaflet-marker-pane, .leaflet-control-container, .maplibregl-canvas-container, .maplibregl-marker, .maplibregl-popup, .maplibregl-ctrl, canvas, svg, [aria-hidden=true], [data-same-ok], script, style, template, noscript, option, select, input, textarea";
  const shown = (el) => {
    if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const d = el.closest("details:not([open])");
    if (d && !el.closest("summary")) return false;   // inside a closed fold
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.display === "none" || s.visibility === "hidden" || +s.opacity < 0.05) return false;
      if (e.tagName === "DIALOG" && !e.open) return false;
      if (e.hidden) return false;
    }
    return true;
  };
  // The scrolling box (sheet, side panel, card) an element sits in: a part scrolled out of sight still counts as on
  // this screen, as the person sees it with a flick. No scrolling box: the element itself must be on the screen.
  const box = (el) => {
    for (let e = el.parentElement; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (/auto|scroll/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 2) return e;
      if (s.position === "fixed") return null;
    }
    return null;
  };
  const vis = (r) => {
    const x1 = Math.max(r.left, 0), y1 = Math.max(r.top, 0), x2 = Math.min(r.right, vw), y2 = Math.min(r.bottom, vh);
    return x2 - x1 >= 4 && y2 - y1 >= 4 ? { x: (x1 + x2) / 2, y: (y1 + y2) / 2 } : null;
  };
  // Seen: shown, on the screen (or in an on-screen scrolling box), and not under a sheet or card on top.
  const seen = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.right <= 0 || r.left >= vw) return false;
    if (!shown(el)) return false;
    const sc = box(el);
    let at = null, inside = el;
    if (sc) {
      const sr = sc.getBoundingClientRect();
      const top = Math.max(r.top, sr.top), bot = Math.min(r.bottom, sr.bottom);
      if (bot - top >= 4) at = vis({ left: r.left, right: r.right, top, bottom: bot });
      else { at = vis(sr); inside = sc; }   // scrolled out of sight: its box must be on screen and on top
    } else at = vis(r);
    if (!at) return false;
    const hit = document.elementFromPoint(at.x, at.y);
    return !!hit && (inside.contains(hit) || hit.contains(inside));
  };
  const TAP = "button, a[href], label, summary, [role=button], [role=switch], [role=tab], [role=option], [role=menuitem]";
  const norm = (t) => (t || "").replace(/\s+/g, " ").trim().toLowerCase();
  const letters = (t) => (t.match(/\p{L}/gu) || []).length;
  // Candidates: blocks of text with at least min letters. Each one stands for its biggest wrapper with the same words.
  const byText = new Map();
  const tops = new Set();
  for (const el of document.body.querySelectorAll("*")) {
    const tc = el.textContent;
    if (!tc || tc.length < min || tc.length > max * 4) continue;   // quick, before the layout read below
    if (el.closest(MAP)) continue;
    const raw = el.innerText;
    if (!raw) continue;
    const t = norm(raw);
    if (t.length > max || letters(t) < min || t.split(" ").length < words) continue;
    let top = el;
    while (top.parentElement && top.parentElement !== document.body && norm(top.parentElement.innerText) === t) top = top.parentElement;
    if (tops.has(top)) continue;
    tops.add(top);
    if (!byText.has(t)) byText.set(t, []);
    byText.get(t).push(top);
  }
  const found = [];
  for (const [t, els] of byText) {
    if (els.length < 2) continue;
    const on = els.filter(seen);
    const apart = on.filter((a) => !on.some((b) => b !== a && (b.contains(a) || a.contains(b))));
    if (apart.length < 2) continue;
    // Text only on controls (a button, or a row of buttons): all of it, or a short name on one of them.
    const ctl = (e) => !!e.closest(TAP) || ![...e.querySelectorAll("*"), e].some((x) => !x.closest(TAP) && [...x.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
    const n = t.split(" ").length;
    if (apart.every(ctl) || (n < 6 && apart.some(ctl))) continue;
    // Rows of one list: the child of the box holding both that holds each is made from the same pattern (same tag and
    // class) and reads differently (its own name). Short labels are fine there, sentences are not.
    const rows = apart.every((a, i) => {
      const b = apart[(i + 1) % apart.length];
      let l = a.parentElement; while (l && !l.contains(b)) l = l.parentElement;
      if (!l) return false;
      const ra = [...l.children].find((c) => c.contains(a)), rb = [...l.children].find((c) => c.contains(b));
      return ra && rb && ra !== rb && ra.tagName === rb.tagName && ra.className === rb.className && norm(ra.innerText) !== norm(rb.innerText);
    });
    if (rows && n < rowWords) continue;
    found.push({ t, els: apart, rows });
  }
  // A double inside a bigger double is the same problem: only the biggest is named.
  const inBig = (f) => found.some((g) => g !== f && g.t.length > f.t.length && f.els.every((e) => g.els.some((b) => b.contains(e))));
  // Where each one is: the nearest box with an id, and the element itself (so the fix is quick to find).
  const at = (e) => { const b = e.closest("[id]"); const c = (e.getAttribute("class") || "").trim().split(/\s+/)[0]; return `${b ? "#" + b.id + " " : ""}${e.tagName.toLowerCase()}${c ? "." + c : ""}`; };
  const out = found.filter((f) => !inBig(f)).map((f) => `"${f.t.slice(0, 70)}${f.t.length > 70 ? "…" : ""}" is shown ${f.els.length} times${f.rows ? " (once on every row of a list)" : ""}: ${[...new Set(f.els.map(at))].join(", ")}`);
  return out.length > 4 ? [...out.slice(0, 4), `and ${out.length - 4} more`] : out;
}
