// Pins never sit on top of each other, and none is too small to see or tap (alex 2026-12-13, iPhone native 3D in Skiing
// at the Brandywine staging area: the snowmobile club's 18 px pin sat over the trail next to the parking webcam, "hard to
// see it from far", "When only two icons at almost same location put it side by side if their is more you can separate
// them when we zoom closer. Make sure it is the same in all sports"). pin-spread.js puts two pins that would touch side
// by side and three or more in one pin with their count, on the flat map, the website's 3D map and (through
// native-pins.js) native 3D; line-icons.js keeps every canvas pin at least 28 px (window.tfPinMin).
// This reads the map after each phone and computer step (as the "twice on screen" check) and lists every two pins people
// can tap that cover each other by more than SHARE of the smaller one, and every pin smaller than MIN px. The pins are
// the flat map's (html pins and tfPinDot canvas pins) when it shows, else the website 3D map's (html markers and its
// "pindots" layer). Names on the map (slackcountry lines, gates, resort names) are words, not pins, and are left out.
// A pin the map fades on purpose (the other pins while a route is open, at 0.75) is left out of the size rule.

export const PIN_OVERLAP_ARGS = { min: 28, share: 0.25 };   // (24 until alex 2026-12-13: "Icon is not visible enough")

// Runs in the page: returns a list of problems (plain sentences, at most a few).
// Pins are laid out again a moment after the map stops (pin-spread.js 30 ms after a move, the web 3D map 4 times a
// second while moving and once it is still), so a step that ends while the map still flies can catch two pins before
// they were spread (2026-12-13: "Village" on Uphill routes, two Blackcomb lifts on Saved tours, on other PRs). When the
// first read finds a problem, this waits for the map to stop, lays the pins out once more and reads again: only what
// is still wrong then is reported (a pin the layout misses stays caught).
export async function pinOverlapProblems(args) {
  // (one function: the page gets only this function's own text)
  function pinOverlapNow({ min, share }) {
    // (pin-spread.js's list of pin kinds; the same here for a page without it)
    const L = window.L, map = window.tfLeaflet, SEL = window.tfPinSel || ".tf-pin, .sp-pin, .sk-pin, .sk-hutpin, .wc-pin, .rp-pin, .mt-pin, .hc-pin, .sa-pin, .lv-pin";
    if (!L || !map) return [];
    const vw = innerWidth, vh = innerHeight, boxes = [], odd = [];
    const on = (r) => r.right > 0 && r.left < vw && r.bottom > 0 && r.top < vh;
    const shown = (el) => { for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === "none" || s.visibility === "hidden") return false; } return true; };
    const faded = (el) => { for (let e = el; e && e.nodeType === 1; e = e.parentElement) if (+getComputedStyle(e).opacity < 0.98) return true; return false; };
    const name = (el, l) => ((l && (l.options.title || "")) || (el && (el.closest("[title]") || {}).title) || (el && el.textContent.trim()) || "a pin").slice(0, 40);
    const g3 = document.querySelector(".is3d") && window.tf3dGl && window.tf3dGl();
    if (!g3) {
      const box = map.getContainer().getBoundingClientRect();
      if (!box.width || !shown(map.getContainer())) return [];
      map.eachLayer((l) => {
        const o = l.options || {};
        if (o.interactive === false || !(l.listens && (l.listens("click") || (l.getPopup && l.getPopup())))) return;
        if (l instanceof L.CircleMarker && typeof o.tfPin === "string" && (o.pin3d || o.tfSpread || l.getRadius() >= 10)) {   // (any canvas pin drawn as a pin: Fishing's own were unseen here until 2026-12-17, Alice Lake)
          if (!o.fillOpacity || l._tfHide || !l._point || !l._map) return;
          const pane = map.getPane((o.renderer && o.renderer.options.pane) || o.pane || "overlayPane");
          if (!pane || !shown(pane)) return;
          const p = map.layerPointToContainerPoint(l._point), s = o.side || l.getRadius() * 2 + 4;
          boxes.push({ n: name(null, l), r: { left: box.left + p.x - s / 2, right: box.left + p.x + s / 2, top: box.top + p.y - s / 2, bottom: box.top + p.y + s / 2 }, fade: false });
        } else if (l instanceof L.Marker && l._icon && !o.tfYou && !o.draggable) {
          const el = l._icon.matches(SEL) ? l._icon : l._icon.querySelector(SEL);
          // A tappable marker drawn as a pin or badge of its own, not the app's pin: never spread, no dark ring, often under
          // 28 px, and this check couldn't see it (MTB bug hunt 2026-12-15, M7: closures, bike parks, trailheads, parking,
          // gates, wildfires and rider-added trails). Its look goes through tfPin, or its class into PIN (pin-spread.js).
          // Not pins: the searched place's own marker, names on the map (Japan's resorts, slackcountry), a route's numbered stops.
          if (!el && !l._icon.querySelector(".ps-pin, .jr-pin, .sc-pin") && !/\b(ps-pin|jr-pin|sc-pin|go-pin)\b/.test(l._icon.className)) {
            const own = [l._icon, l._icon.firstElementChild].filter(Boolean).map((e) => String(e.className && e.className.baseVal != null ? e.className.baseVal : e.className)).join(" ");
            if (/(^|[\s-])(pin|badge)(\s|$)/.test(own) && shown(l._icon) && on(l._icon.getBoundingClientRect())) odd.push(`"${name(l._icon, l)}" is a map pin that isn't the app's pin (${(own.match(/\S*-(pin|badge)\b/) || [own.trim()])[0]})`);
            return;
          }
          if (!el || l._icon.querySelector(".ps-pin") || !shown(el)) return;
          boxes.push({ n: name(el, l), r: el.getBoundingClientRect(), fade: faded(el) });
        }
      });
    } else {
      const cont = g3.getContainer(), cr = cont.getBoundingClientRect();
      // A canvas pin whose spot is outside the 3D map isn't drawn: on a computer the map starts right of the side panel,
      // and pins 200+ km off on the turned map's horizon, left of it, counted as on top of each other (2026-12-19
      // snowmobile hunt, with the club pins on from the first open).
      const inMap = (x, y) => x >= cr.left && x <= cr.right && y >= cr.top && y <= cr.bottom;
      for (const mk of cont.querySelectorAll(".maplibregl-marker:not(.tf-crowd):not(.tf-off)")) {
        const el = mk.matches(SEL) ? mk : mk.querySelector(SEL);
        if (!el || !shown(el)) continue;
        boxes.push({ n: name(el), r: el.getBoundingClientRect(), fade: faded(el) });
      }
      const src = g3.getSource("pindots"), d = src && src.serialize && src.serialize().data;
      for (const f of (d && d.features) || []) {
        const s = +(String(f.properties.im).split(":")[3]) || 0, o = f.properties.o || [0, 0], p = g3.project(f.geometry.coordinates);
        const x = cr.left + p.x + o[0], y = cr.top + p.y + o[1];
        if (!inMap(x, y)) continue;
        boxes.push({ n: "a map pin", r: { left: x - s / 2, right: x + s / 2, top: y - s / 2, bottom: y + s / 2 }, fade: false });
      }
      // A sport's own 3D pin layer (map3d.js tf3dExtPins: Fishing's "fs-pts"), unseen here until 2026-12-17 (Alice Lake).
      for (const x of Object.values(window.tf3dExtPins || {})) {
        const es = x.source && g3.getSource(x.source), ed = es && es.serialize && es.serialize().data;
        for (const f of (ed && ed.features) || []) {
          const s = +f.properties.s || 0, o = f.properties.o || [0, 0];
          if (s < 20) continue;   // (the small dots of a zoomed-out view, as on the flat map: not pins)
          const p = g3.project(f.geometry.coordinates), cx = cr.left + p.x + o[0], cy = cr.top + p.y + o[1];
          if (!inMap(cx, cy)) continue;
          boxes.push({ n: f.properties.n || "a map pin", r: { left: cx - s / 2, right: cx + s / 2, top: cy - s / 2, bottom: cy + s / 2 }, fade: false });
        }
      }
    }
    const seen = boxes.filter((b) => on(b.r) && b.r.right - b.r.left > 0);
    const out = [];
    for (const b of seen) {
      const w = b.r.right - b.r.left, h = b.r.bottom - b.r.top;
      if (!b.fade && Math.min(w, h) < min - 0.5) out.push(`"${b.n}" is ${Math.round(Math.min(w, h))} px, smaller than ${min} px`);
    }
    for (let i = 0; i < seen.length; i++) for (let j = i + 1; j < seen.length; j++) {
      const a = seen[i].r, b = seen[j].r;
      const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (x <= 0 || y <= 0) continue;
      const small = Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top));
      if (x * y > share * small) out.push(`"${seen[i].n}" and "${seen[j].n}" sit on top of each other`);
    }
    return [...new Set(odd.concat(out))].slice(0, 4);
  }

  const first = pinOverlapNow(args);
  if (!first.length) return first;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const g3 = document.querySelector(".is3d") && window.tf3dGl && window.tf3dGl(), map = window.tfLeaflet;
  // The 3D map still opening ("Loading the mountains…" up): the ground rises under the pins and carries them up the screen,
  // so on a slow runner two could cross just as they were read (moto's Crown land step, PRs 1507 and 1508, 2026-12-25:
  // two fords and a bridge, the note still up in both pictures). Read once the note is gone (the app takes it away
  // after 20 s at the latest).
  const opening = () => !!(g3 && document.querySelector(".g3-wait"));
  for (let t = 0; t < 200 && opening(); t++) await wait(100);
  for (let t = 0; t < 40; t++) {
    const moving = (g3 && g3.isMoving && g3.isMoving()) || (map && (map._animatingZoom || (map._panAnim && map._panAnim._inProgress)));
    if (!moving) break;
    await wait(100);
  }
  try { if (window.tfPinSpread) window.tfPinSpread.run(); } catch {}
  try { if (g3 && window.tf3dUnclutter) window.tf3dUnclutter(); } catch {}
  await wait(250);
  // Just after a jump to another place the 3D map's ground is still coming in, and each piece carries the pins on it up
  // the screen until the app lays them out again, up to 250 ms later: read in between, two could cross ("Village" at
  // Bromont, PR 1512, 2026-12-26: apart in the picture taken a moment after). While the ground loads (5 s at the most)
  // it is read again; an overlap still there once it has loaded is reported.
  let last = pinOverlapNow(args);
  for (let t = 0; last.length && t < 20 && g3 && g3.areTilesLoaded && !g3.areTilesLoaded(); t++) { await wait(250); last = pinOverlapNow(args); }
  if (last.length && g3) { await wait(300); last = pinOverlapNow(args); }   // (the layout after the last piece)
  return last;
}
