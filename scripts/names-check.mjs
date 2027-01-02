// What a screen reader says and what tired eyes can read (check of 2026-12-28: the map's compass button had no name,
// every 3D pin was called "Map marker", and small white-on-colour labels were as low as 3.2 to 1). Runs in the page
// after every phone and computer step (phone-test.mjs). Fails on:
// - a button, link or pin on the screen with no name, or a pin that has a title but is still called "Map marker";
// - the small coloured labels below under 4.5 to 1 against what is behind them;
// - a Key button something else covers (Fishing's sat under the map's credits on computers), or a switch that is off in
//   another colour than the rest (found open 2027-01-01).
// lowText reads every text on the screen the same way: the dark mode check (conditions-test.mjs) runs it in each sport.
export function nameProblems() {
  const LABELS = ".diff, .hk-pill.on, .fs-sea, .mt-bike em, .lm-colours button[aria-pressed=true], .acct-legal a, .fs-st, .hn-open, .hk-today-h, .mt-g, .mt-link, .mt-pill.on, .mt-seg button.on, .hn-btn, .sk-tripgo, .fs-routebtn, .rk-ok, .sk-wbst .sk-note, .sk-book .sk-note, .uh-who";
  const out = new Set();
  const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && getComputedStyle(e).visibility !== "hidden" && !e.closest("[aria-hidden=true], [inert]"); };
  const at = (e) => `${e.id ? "#" + e.id : e.tagName.toLowerCase() + "." + String(e.getAttribute("class") || "").split(" ")[0]}${e.parentElement && e.parentElement.closest("[id]") ? " in #" + e.parentElement.closest("[id]").id : ""}`;
  for (const e of document.querySelectorAll("button, a[href], [role=button]")) {
    if (!seen(e)) continue;
    const by = e.getAttribute("aria-labelledby"), pic = e.querySelector("img[alt]:not([alt='']), svg title, [aria-label]");
    if (!(e.getAttribute("aria-label") || e.title || e.textContent || (by && document.getElementById(by)) || pic || "").toString().trim()) out.add(`${at(e)} has no name`);
    if (e.classList.contains("maplibregl-marker") && e.title && /^(Map marker|Repère sur la carte)$/.test(e.getAttribute("aria-label") || "")) out.add(`the pin "${e.title.slice(0, 40)}" is called only "Map marker"`);
  }
  for (const k of document.querySelectorAll(".fs-keybtn, .hn-keybtn, .hk-keybtn, .mt-keybtn")) {
    if (!seen(k)) continue;
    const r = k.getBoundingClientRect();
    const over = [0.2, 0.5, 0.8].flatMap((x) => [0.2, 0.5, 0.8].map((y) => document.elementFromPoint(r.left + r.width * x, r.top + r.height * y))).find((t) => t && t.closest(".leaflet-control-attribution"));
    if (over) out.add("the map's credits cover the Key button");
  }
  const offs = [...document.querySelectorAll(".fs-sw, .hn-sw-input, .hk-sw, .mt-sw, .nb-sw")].filter((e) => !e.checked && seen(e) && getComputedStyle(e).opacity !== "0");
  if (offs.length) {
    const t = document.createElement("i"); t.style.background = "var(--sw-off)"; document.body.append(t);
    const want = getComputedStyle(t).backgroundColor; t.remove();
    const odd = offs.find((e) => !e.getAnimations().length && getComputedStyle(e).backgroundColor !== want);
    if (odd) out.add(`a switch that is off (${at(odd)}) is ${getComputedStyle(odd).backgroundColor}, every other one ${want}`);
  }
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  ctx.canvas.width = ctx.canvas.height = 1;
  const paint = (list) => { ctx.clearRect(0, 0, 1, 1); for (const c of list) { ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); } return ctx.getImageData(0, 0, 1, 1).data; };
  const lum = (d) => { const [r, g, b] = [d[0], d[1], d[2]].map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  for (const e of document.querySelectorAll(LABELS)) {
    if (!seen(e) || !e.innerText.trim()) continue;
    const behind = []; let solid = false, faded = false;
    for (let x = e; x && !solid; x = x.parentElement) {
      const s = getComputedStyle(x);
      if (s.backgroundImage !== "none" || +s.opacity < 1) { faded = true; break; }   // a picture or a switched-off label: not measured
      behind.unshift(s.backgroundColor); solid = paint([s.backgroundColor])[3] === 255;
    }
    if (faded || !solid) continue;
    const a = lum(paint(behind)), b = lum(paint([...behind, getComputedStyle(e).color])), r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (r < 4.49) out.add(`"${e.innerText.trim().slice(0, 30)}" (${at(e)}) is ${r.toFixed(2)} to 1, under 4.5`);
  }
  return [...out].slice(0, 6);
}

// Every text on the screen under 4.5 to 1 (3 to 1 when it is big), on what is really behind it. Left out: pictures and
// see-through or switched-off parts (their real colour can't be read here), the map, and the bite stars (a picture with its own
// spoken words; the empty ones are faint on purpose).
export function lowText() {
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  ctx.canvas.width = ctx.canvas.height = 1;
  const paint = (list) => { ctx.clearRect(0, 0, 1, 1); for (const c of list) { ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); } return ctx.getImageData(0, 0, 1, 1).data; };
  const lum = (d) => { const [r, g, b] = [d[0], d[1], d[2]].map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const out = new Map();
  for (const e of document.querySelectorAll("body *")) {
    const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();
    if (!own || !e.getClientRects().length || e.closest(".leaflet-pane, .leaflet-control-attribution, .maplibregl-map, svg, [aria-hidden=true], [role=img], .fs-stars, .tf-toast, :disabled, [aria-disabled=true]")) continue;
    const s = getComputedStyle(e), px = parseFloat(s.fontSize);
    if (s.visibility === "hidden" || !px) continue;
    const behind = []; let solid = false, skip = false;
    for (let x = e; x && !solid; x = x.parentElement) {
      const t = getComputedStyle(x);
      if (t.backgroundImage !== "none" || +t.opacity < 1) { skip = true; break; }
      behind.unshift(t.backgroundColor); solid = paint([t.backgroundColor])[3] === 255;
    }
    if (skip || !solid) continue;
    const a = lum(paint(behind)), b = lum(paint([...behind, s.color])), r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const want = px >= 24 || (px >= 18.66 && +s.fontWeight >= 700) ? 3 : 4.5;
    const key = `${e.parentElement.className}>${e.className}`;
    if (r < want - 0.01 && !out.has(key)) out.set(key, `"${own.slice(0, 30)}" (${e.closest("[id]") ? "in #" + e.closest("[id]").id + ", " : ""}${r.toFixed(2)} to 1)`);
  }
  return [...out.values()].slice(0, 8);
}
