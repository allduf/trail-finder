// Screen layout check (alex 2026-12-01: "how can we make the test better so it reduce the amount of bug"). The phone
// test ran every sport at iPhone size, but a bar or button in the wrong place passed as long as no script failed: the
// "Tap the map where you caught it" bar sat under the iPhone's time and battery and over the sport, Layers and 3D
// buttons (alex found it, fixed in #1070). This reads the screen after each phone step and lists:
//  - text or a button under the iPhone's status bar (the top SAFE.top points) or a button on the home bar (the bottom
//    SAFE.bottom points), with the page's safe area set as on alex's iPhone (see safeAreaCss below);
//  - a button covered by a small bar, card or another button on top of it (a sheet or a full card over the map is not
//    a problem: only something smaller than OVERLAY_MAX of the screen counts);
//  - a button cut off by the side of the screen;
//  - a search or text box whose grey hint doesn't fit in it (Plan a tour's "Or type your plan: start at…, ski…, fi",
//    Skiing feature review 2026-12-01).
// The map's own drawing (trail names, markers, popups on the map) is left out: the map moves under the bars on purpose.

// alex's iPhone (15/16 Pro Max, 430 x 932 points): the status bar with the Dynamic Island is 59 points, the home bar 34.
export const SAFE = { top: 59, bottom: 34 };

// The page reads the iPhone's safe area with env(safe-area-inset-*). A test browser has none (all 0), so the phone test
// serves the site's own .html, .css and .js with alex's iPhone values in their place.
export function safeAreaCss(text) {
  return text
    .replace(/env\(\s*safe-area-inset-top\s*(?:,[^()]*(?:\([^()]*\))?[^()]*)?\)/g, `${SAFE.top}px`)
    .replace(/env\(\s*safe-area-inset-bottom\s*(?:,[^()]*(?:\([^()]*\))?[^()]*)?\)/g, `${SAFE.bottom}px`)
    .replace(/env\(\s*safe-area-inset-(?:left|right)\s*(?:,[^()]*(?:\([^()]*\))?[^()]*)?\)/g, "0px");
}

const OVERLAY_MAX = 0.35;   // a layer on top covering less than this share of the screen is a bar or a small card

// Runs in the page: returns a list of problems (plain sentences, at most a few of each kind).
export function layoutProblems({ top, bottom, overlayMax }) {
  const vw = innerWidth, vh = innerHeight;
  const MAP = ".leaflet-pane, .leaflet-marker-pane, .maplibregl-canvas-container, .maplibregl-marker, .maplibregl-popup, .maplibregl-ctrl-attrib, .leaflet-control-attribution, canvas";
  const TAP = "button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=switch], [role=tab]";
  const label = (el) => {
    const t = (el.getAttribute("aria-label") || el.textContent || el.getAttribute("title") || el.value || "").replace(/\s+/g, " ").trim();
    return `"${(t || el.id || el.getAttribute("class") || el.tagName).toString().slice(0, 40)}"`;
  };
  const shown = (el) => {
    if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const d = el.closest("details:not([open])");
    if (d && !el.closest("summary")) return false;   // inside a closed "How to..." fold
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.display === "none" || s.visibility === "hidden" || +s.opacity < 0.05) return false;
      if (e.tagName === "DIALOG" && !e.open) return false;
      if (e.hidden) return false;
    }
    return true;
  };
  // The part of el the person can see: its box cut by every ancestor that clips (scrolling lists, sheets) and the screen.
  const seen = (el) => {
    let r = el.getBoundingClientRect(), x1 = r.left, y1 = r.top, x2 = r.right, y2 = r.bottom;
    // The page itself (html, body: overflow hidden on the app) is the screen, checked below: only boxes inside it clip.
    for (let e = el.parentElement; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.overflowX !== "visible" || s.overflowY !== "visible") {
        const c = e.getBoundingClientRect();
        if (s.overflowX !== "visible") { x1 = Math.max(x1, c.left); x2 = Math.min(x2, c.right); }
        if (s.overflowY !== "visible") { y1 = Math.max(y1, c.top); y2 = Math.min(y2, c.bottom); }
      }
      if (s.position === "fixed") break;
    }
    return { x1, y1, x2, y2, full: r };
  };
  const out = { top: [], home: [], covered: [], cut: [], hint: [] };
  const ctx = document.createElement("canvas").getContext("2d");
  const els = [...document.body.querySelectorAll("*")].filter((el) => !el.closest(MAP) && !el.closest("[aria-hidden=true]"));
  for (const el of els) {
    const tap = el.matches(TAP);
    const text = !tap && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!tap && !text) continue;
    if (tap && el.parentElement && el.parentElement.closest(TAP)) continue;   // a button inside a button: the outer one counts
    const b = el.getBoundingClientRect();
    if (b.width < 2 || b.height < 2 || b.bottom <= 0 || b.top >= vh || b.right <= 0 || b.left >= vw) continue;   // quick: nothing on screen
    const v = seen(el);
    if (v.x2 - v.x1 < 2 || v.y2 - v.y1 < 2 || v.y2 <= 0 || v.y1 >= vh || v.x2 <= 0 || v.x1 >= vw) continue;
    if (!shown(el)) continue;
    // Under the status bar: more than 4 points of it in the top band.
    if (v.y1 < top - 4 && v.y2 > 4) out.top.push(`${tap ? "button" : "text"} ${label(el)} at ${Math.round(v.y1)} pt from the top`);
    if (!tap) continue;
    // A grey hint cut off: the empty box's placeholder wider than the room inside it.
    if (el.matches("input[placeholder]") && !el.value && el.placeholder) {
      const s = getComputedStyle(el), room = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - (el.type === "search" ? 4 : 0);
      ctx.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      if (room > 20 && ctx.measureText(el.placeholder).width > room + 2) out.hint.push(`the hint "${el.placeholder.slice(0, 40)}" doesn't fit in its box`);
    }
    if (v.y2 > vh - bottom + 4 && v.y1 < vh - 4) out.home.push(`button ${label(el)} on the home bar (${Math.round(vh - v.y2)} pt from the bottom)`);
    // Cut off: past the side of the screen and not in a list that scrolls sideways (whose clipped part is on purpose).
    if ((v.full.left < -1 || v.full.right > vw + 1) && v.x1 === v.full.left && v.x2 === v.full.right)
      out.cut.push(`button ${label(el)} cut off by the side of the screen`);
    // Covered: what a tap on its middle reaches.
    const cx = (Math.max(v.x1, 0) + Math.min(v.x2, vw)) / 2, cy = (Math.max(v.y1, 0) + Math.min(v.y2, vh)) / 2;
    const hit = document.elementFromPoint(cx, cy);
    if (!hit || hit === el || el.contains(hit) || hit.contains(el) || hit.closest(MAP)) continue;
    // The layer on top: the positioned ancestors of what was hit that don't hold the button too. The biggest one says
    // what it is: a sheet, a menu, a card or a dimmed backdrop over the map is on purpose; a bar or a button is not.
    // A list scrolling under its own sticky heading (both in the same scrolling box) is on purpose too.
    let layer = hit, share = 0, scrolls = false;
    const area = (r) => (Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0))) / (vw * vh);
    for (let e = hit; e && e !== document.body; e = e.parentElement) {
      if (e.contains(el)) {   // the box holding both: inside a scrolling list (the nearest one up from here)?
        for (let a = e; a && a !== document.body; a = a.parentElement) {
          const s = getComputedStyle(a);
          if (/auto|scroll/.test(s.overflowY + s.overflowX)) { scrolls = true; break; }
          if (s.position === "fixed") break;
        }
        break;
      }
      const p = getComputedStyle(e).position;
      if (p === "fixed" || p === "absolute" || p === "sticky" || e.tagName === "DIALOG") { layer = e; share = Math.max(share, area(e.getBoundingClientRect())); }
    }
    share = Math.max(share, area(hit.getBoundingClientRect()));
    if (share >= overlayMax || scrolls) continue;
    const over = hit.closest(TAP) || layer;
    out.covered.push(`button ${label(el)} is under ${label(over)}`);
  }
  const uniq = (a) => [...new Set(a)];
  const say = (a, max = 3) => { a = uniq(a); return a.length > max ? [...a.slice(0, max), `and ${a.length - max} more`] : a; };
  return [...say(out.top), ...say(out.home), ...say(out.covered), ...say(out.cut), ...say(out.hint)];
}

export const LAYOUT_ARGS = { top: SAFE.top, bottom: SAFE.bottom, overlayMax: OVERLAY_MAX };
