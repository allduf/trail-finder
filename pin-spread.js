// Pins never sit on top of each other (alex 2026-12-13, iPhone native 3D in Skiing at the Brandywine staging area: the
// snowmobile club's pin sat over the trail next to the parking webcam, small and hard to tap: "When only two icons at
// almost same location put it side by side if their is more you can separate them when we zoom closer. Make sure it is
// the same in all sports").
// After each zoom and each time pins come or go, the pins people can tap on the flat map (the app's pin: line-icons.js
// tfPin html markers and tfPinDot canvas pins, in every sport and region) are looked at on the screen:
//  - two that would touch are put side by side, level, a little apart, around the middle of the two;
//  - three or more that would touch become one pin with their count where they are. A tap on it zooms in until they
//    come apart (each zoom works it out again); at the map's closest zoom, or when they share one spot, they open in a
//    ring around it instead. On the phones' native 3D map a tap there opens the ring (older app builds), or flies in.
// The open pin (yellow ring) is never hidden in a group: it stays, with the group's pin beside it. Nothing moves on the ground: a pin's own spot stays where
// it is (its card, its distance, a route to it); only where its picture sits on the screen changes, by a few pixels.
// Native 3D (native-pins.js) sends each pin where it is shown here and the groups as their own pins, so the phones show
// the same; the website's 3D map does the same with its own pins (map3d.js, with tfPinClusters below).
// The phone test fails if two pins touch on the screen in any sport step (scripts/pins-overlap-check.mjs).
(() => {
  "use strict";
  const map = window.tfLeaflet, L = window.L;
  if (!map || !L || window.tfPinSpread) return;
  const GAP = 4;   // room between two pins put side by side (screen pixels)
  const GROUP = 34;   // a group's pin (the "big" pin)
  const NATIVE_ROOM = 1.45;   // pins' room under native 3D (2^0.5 between whole zooms, and a little for the tilt)
  // Native 3D's own screen (its tilt and turn known, below): room for the ground's heights, which move a pin up or down
  // the screen (more the more the map is tilted) and which the page doesn't know.
  const VIEW_ROOM = 1.25, TILT_ROOM = 0.35;
  const nativeOpen = () => !!(window.tfNative && window.tfNative.isOpen && window.tfNative.isOpen());
  const t = (s) => (window.tfLang && window.tfLang.t ? window.tfLang.t(s) : s);

  // ---------- which pins touch, and where they go (also used by map3d.js for the website's 3D map) ----------
  // items: [{ x, y, w, h, on }] (centre and size on the screen). Returns, for each item, null (stays) or { dx, dy }
  // (moved by that much), or { g } (in group g); groups: [{ x, y, n, members, zoom }] where zoom is how many zoom levels
  // in they come apart (Infinity: on the same spot).
  function clusters(items, gap = GAP) {
    const parent = items.map((_, i) => i);
    const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
    const touch = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + gap;
    for (const [a, b] of items.join || []) parent[find(a)] = find(b);   // (pins put together by layout, beside a button)
    // A grid of 64 px cells: only pins in the same or next cells are compared (hundreds of pins, a few ms).
    const cell = items.cell || 64, grid = new Map(), key = (cx, cy) => cx * 100003 + cy;
    items.forEach((it, i) => {
      const cx = Math.floor(it.x / cell), cy = Math.floor(it.y / cell);
      for (let ax = cx - 1; ax <= cx + 1; ax++) for (let ay = cy - 1; ay <= cy + 1; ay++)
        for (const j of grid.get(key(ax, ay)) || []) if (touch(it, items[j])) parent[find(i)] = find(j);
      const k = key(cx, cy);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(i);
    });
    // Two side by side, level, around the middle of the two (the left one stays on the left).
    const pairOf = (m) => {
      const [a, b] = items[m[0]].x <= items[m[1]].x ? m : [m[1], m[0]];
      const A = items[a], B = items[b], mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2, half = ((A.w + B.w) / 2 + gap) / 2;
      return [[a, { x: mx - half, y: my }], [b, { x: mx + half, y: my }]];
    };
    // A pair put side by side, or a group's pin, that then touches another pin or group joins it (where everything ends
    // up), until none does.
    let comps, pairs, many;
    for (let round = 0; round < 16; round++) {
      comps = new Map();
      items.forEach((it, i) => { const r = find(i); if (!comps.has(r)) comps.set(r, []); comps.get(r).push(i); });
      pairs = []; many = [];
      const boxes = [];   // what shows: { x, y, w, h, r (its group) }
      for (const [r, m] of comps) {
        if (m.length === 1) { const it = items[m[0]]; boxes.push({ x: it.x, y: it.y, w: it.w, h: it.h, r }); }
        else if (m.length === 2) { pairs.push(m); for (const [i, p] of pairOf(m)) boxes.push({ x: p.x, y: p.y, w: items[i].w, h: items[i].h, r }); }
        else { many.push(m); boxes.push({ x: m.reduce((t, i) => t + items[i].x, 0) / m.length, y: m.reduce((t, i) => t + items[i].y, 0) / m.length, w: 0, h: 0, r, many: true }); }
      }
      // (a group's pin is drawn as big as the map draws pins there: items.drawn, native 3D's tilted map)
      for (const b of boxes) if (b.many) { const d = GROUP * (items.drawn ? items.drawn(b.y) : 1); b.w = d * (items.room || 1); b.h = d * (items.roomY || items.room || 1); }
      let joined = false;
      if (pairs.length || many.length) {
        // (the same 64 px grid: hundreds of pins stay a few ms)
        const bg = new Map();
        for (const A of boxes) {
          const cx = Math.floor(A.x / cell), cy = Math.floor(A.y / cell);
          for (let ax = cx - 1; ax <= cx + 1; ax++) for (let ay = cy - 1; ay <= cy + 1; ay++)
            for (const C of bg.get(key(ax, ay)) || []) if (A.r !== C.r && touch(A, C) && find(A.r) !== find(C.r)) { parent[find(C.r)] = find(A.r); joined = true; }
          const k = key(cx, cy);
          if (!bg.has(k)) bg.set(k, []);
          bg.get(k).push(A);
        }
      }
      if (!joined) break;
    }
    const out = items.map(() => null), groups = [];
    for (const m of pairs) for (const [i, p] of pairOf(m)) out[i] = { dx: p.x - items[i].x, dy: p.y - items[i].y };
    for (const m of many) {
      const g = groups.length;
      let sx = 0, sy = 0, zoom = 0;
      for (const i of m) { sx += items[i].x; sy += items[i].y; out[i] = { g }; }
      // How far in they come apart: the pair that touches most needs the most.
      for (const i of m) for (const j of m) {
        if (j <= i) continue;
        const A = items[i], B = items[j];
        if (!touch(A, B)) continue;
        const kx = Math.abs(A.x - B.x) > 0.5 ? ((A.w + B.w) / 2 + gap) / Math.abs(A.x - B.x) : Infinity;
        const ky = Math.abs(A.y - B.y) > 0.5 ? ((A.h + B.h) / 2 + gap) / Math.abs(A.y - B.y) : Infinity;
        zoom = Math.max(zoom, Math.log2(Math.min(kx, ky)));
      }
      groups.push({ x: sx / m.length, y: sy / m.length, n: m.length, members: m, all: m, zoom });
    }
    return { moves: out, groups, comps: [...comps.values()] };
  }
  window.tfPinClusters = clusters;
  // A ring of n pins around a spot, the first at the top (when they can't come apart by zooming).
  function ring(items, members, x, y, gap = GAP) {
    const w = Math.max(...members.map((i) => Math.max(items[i].w, items[i].h)));
    const r = Math.max(w + gap, (members.length * (w + gap)) / (2 * Math.PI));
    return members.map((i, k) => { const a = -Math.PI / 2 + (k * 2 * Math.PI) / members.length; return [i, { dx: x + r * Math.cos(a) - items[i].x, dy: y + r * Math.sin(a) - items[i].y }]; });
  }
  window.tfPinRing = ring;

  // ---------- a planned route's numbered points (Start, 1, 2 ... End) ----------
  // alex's recording of 2026-12-29 (a ski tour in 3D): point 6 sat behind 4 and 5, and 2 behind 1. They are never put
  // together in a count pin (each number says where the route goes): the ones that would touch are pushed apart, just as
  // far as they need. items: [{ x, y, w, h }] (middle and size on the screen). Returns { dx, dy } for each.
  // Used by every sport's planned points: a flat map marker with options.tfLabel (native 3D is sent the same places), and
  // the website's 3D map through tfLabels3d.
  function labelSpread(items, gap = 3) {
    const at = items.map((b) => ({ x: b.x, y: b.y }));
    for (let round = 0; round < 60; round++) {
      let hit = false;
      for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
        const A = at[i], B = at[j], ox = (items[i].w + items[j].w) / 2 + gap - Math.abs(A.x - B.x), oy = (items[i].h + items[j].h) / 2 + gap - Math.abs(A.y - B.y);
        if (ox <= 0.5 || oy <= 0.5) continue;
        hit = true;
        // (the shorter way out; on one spot, the earlier point goes left)
        if (ox <= oy) { const s = (A.x <= B.x ? -1 : 1) * ox / 2; A.x += s; B.x -= s; } else { const s = (A.y <= B.y ? -1 : 1) * oy / 2; A.y += s; B.y -= s; }
      }
      if (!hit) break;
    }
    return at.map((p, i) => ({ dx: p.x - items[i].x, dy: p.y - items[i].y }));
  }
  window.tfLabelSpread = labelSpread;
  // The website's 3D map: its own markers (maplibregl), kept apart as it turns. Asks MapLibre only where a spot is on the
  // screen (project: no reading of the picture). Stops by itself once the markers are taken off.
  window.tfLabels3d = (gl, mks) => {
    if (!gl || mks.length < 2) return;
    let wait = 0;
    const lay = () => {
      wait = 0;
      const on = mks.filter((m) => m._map === gl && !(m.isDraggable && m.isDraggable() && m._state === "active"));
      if (!mks.some((m) => m._map === gl)) { gl.off("move", soon3d); return; }
      const items = on.map((m) => { const p = gl.project(m.getLngLat()), el = m.getElement(), k = el.firstElementChild || el; return { x: p.x, y: p.y, w: k.offsetWidth || el.offsetWidth || 24, h: k.offsetHeight || el.offsetHeight || 22 }; });
      labelSpread(items).forEach((d, i) => { const o = on[i].getOffset(), x = Math.round(d.dx), y = Math.round(d.dy); if (o.x !== x || o.y !== y) on[i].setOffset([x, y]); });
    };
    const soon3d = () => { if (!wait) wait = setTimeout(lay, 100); };
    // Picked up to be moved: back on its own spot, so it's dropped where it's seen.
    mks.forEach((m) => { if (m.on) m.on("dragstart", () => m.setOffset([0, 0])); });
    gl.on("move", soon3d);
    lay();
  };

  // ---------- the flat map ----------
  // A marker shown a few pixels off its spot (_tfShift) or hidden in a group (_tfHide): kept when Leaflet makes its icon
  // again (a pin picked or let go) and through zooms.
  const setPos = L.Marker.prototype._setPos;
  L.Marker.prototype._setPos = function (pos) { setPos.call(this, this._tfShift ? pos.add(this._tfShift) : pos); };
  const initIcon = L.Marker.prototype._initIcon;
  L.Marker.prototype._initIcon = function () {
    initIcon.call(this);
    if (this._icon && (this._tfHide || this._tfNear)) { this._icon.classList.toggle("tf-grouped", !!this._tfHide); this._icon.classList.toggle("tf-near", !!this._tfNear); }
  };
  const SIZE = { sm: 28, big: 34 };   // (an html pin's usual size, when the flat map is out of sight)
  // The pins: the app's pin (tfPin) and the sports' own pin boxes of the same look (saved spots, Skiing's tour starts,
  // parking and huts, webcams, Rogers Pass parking, ADV stops, heli and cat skiing, ski areas, friends' live spots).
  // Names on the map (slackcountry lines and gates, Japan's resorts) are words, not pins: they keep their own declutter.
  const PIN = ".tf-pin, .sp-pin, .sk-pin, .sk-hutpin, .wc-pin, .rp-pin, .mt-pin, .hc-pin, .sa-pin, .lv-pin";
  window.tfPinSel = PIN;
  const css = document.createElement("style");
  // Every pin on a map has a dark ring and a shadow round its white edge, so it reads on snow (Winter, Satellite) as well
  // as on dark forest (alex 2026-12-13, native 3D on Satellite at Brandywine: "Icon is not visible enough"): the html
  // pins here, the canvas pins in line-icons.js (tfPinCanvas), native 3D's pictures in native-pins.js.
  // Hidden in a group: no picture and no tap. A wider tap area around every pin (40 px: Apple's 44 pt less the pin's
  // own edge), but only to the pin's edge when another sits beside it, so a tap goes to the one under the finger.
  css.textContent = `.leaflet-marker-icon.tf-grouped { visibility: hidden !important; pointer-events: none !important; }
.leaflet-marker-icon :is(${PIN})::before { content: ""; position: absolute; inset: -8px; border-radius: 12px; }
.leaflet-marker-icon.tf-near :is(${PIN})::before { inset: -2px; }
.tf-pin.tf-pin-group { font-size: 14px; }
.tf-pin-group > .tf-shut { position: absolute; top: -6px; right: -6px; width: 17px; height: 17px; box-sizing: border-box; border-radius: 6px; background: #e5484d; border: 1.5px solid #fff; color: #fff; display: grid; place-items: center; box-shadow: 0 0 0 1px #000a; }
:is(.leaflet-marker-icon, .maplibregl-marker) :is(${PIN}):not(.on, .late) { box-shadow: 0 0 0 1.5px #000a, 0 2px 6px #0009 !important; }
:is(.leaflet-marker-icon, .maplibregl-marker) :is(${PIN}).on { box-shadow: 0 0 0 3px #ffe14d, 0 0 0 4.5px #000a, 0 2px 6px #0009 !important; }`;
  document.head.append(css);

  const panes = new Map();
  const paneShown = (name) => {
    if (!panes.has(name)) { const el = map.getPane(name); panes.set(name, !!el && getComputedStyle(el).display !== "none"); }
    return panes.get(name);
  };
  const isDot = (l) => l instanceof L.CircleMarker && (l.options.pin3d || l.options.tfSpread) && typeof l.options.tfPin === "string";   // (tfSpread: Fishing's own canvas pins)
  const tapsTo = (l) => l.options.interactive !== false && (l.listens("click") || (l.getPopup && l.getPopup()));
  // Where native 3D shows the ground (alex 2026-12-18, iPhone native 3D at Niseko: count pins on top of each other and on
  // a red pin, a resort's name on a pin): the flat map under it is seen from straight above and isn't turned with it, so
  // pins well apart there sat on top of each other on the tilted map's far ground, and the ground past the flat map's
  // edges was never laid out. Worked out from its last camera as native-map.js frame() does (flat ground, MapLibre's field
  // of view). to(p): a flat map point (container pixels) on the native screen, k: how much smaller the far ground is there
  // (null: behind the camera); from(p): back again. null: no native map, or its tilt isn't known yet.
  function nativeView() {
    const cam = nativeOpen() && window.tfNativeCam ? window.tfNativeCam() : null;
    if (!cam || ![cam.lat, cam.lon, cam.zoom, cam.pitch].every(Number.isFinite)) return null;
    const R = Math.PI / 180, W = innerWidth, H = innerHeight, D = 1.5 * H;   // D: the camera's distance to the screen's middle
    const tilt = Math.min(80, Math.max(0, cam.pitch)) * R, st = Math.sin(tilt), ct = Math.cos(tilt);
    const turn = -((cam.bearing || 0) + (map.getBearing ? map.getBearing() || 0 : 0)) * R, s = Math.sin(turn), c = Math.cos(turn);
    const size = 2 ** (cam.zoom + 1 - map.getZoom()), mid = map.latLngToContainerPoint([cam.lat, cam.lon]);
    return {
      W, H, tilt: st,
      to(p) {
        const vx = (p.x - mid.x) * size, vy = (p.y - mid.y) * size, x = vx * c - vy * s, y = vx * s + vy * c, deep = D - y * st;
        if (deep < D / 10) return null;
        const k = D / deep;
        return { x: W / 2 + x * k, y: H / 2 + y * ct * k, k };
      },
      from(p) {
        // (never up to the skyline: as far as 20 camera distances)
        const sx = p.x - W / 2, sy = p.y - H / 2, y = (sy * D) / Math.max(D * ct + sy * st, (D * ct) / 20), k = D / (D - y * st), x = sx / k;
        return L.point(mid.x + (x * c + y * s) / size, mid.y + (y * c - x * s) / size);
      },
      // How big a pin w by h pixels is drawn there (MapLibre draws a far pin up to half smaller, a near one bigger).
      drawn: (k) => 0.5 + 0.5 * k,
      kAt: (y) => { const sy = y - H / 2; return 1 + (sy * st) / Math.max(D * ct, 1); },   // k at that height on the screen
    };
  }
  // The pins on the screen now, with where they are shown and how big. V: native 3D's own screen (nativeView), else null.
  function onScreen(V) {
    const out = [], size = map.getSize(), box = map.getContainer().getBoundingClientRect(), pad = 40;
    // (only the ground native 3D is sent pins for: one near the skyline grouped with others past it went with their count pin)
    // (the same area as native-pins.js sends: far out, tfNativeSeen alone ends a few pixels above the screen's edge, and
    // Fishing's pins there were sent on top of each other, never laid out, 2026-12-23)
    const seen = V && window.tfSeen ? window.tfSeen(2) : null;
    panes.clear();
    map.eachLayer((l) => {
      const o = l.options;
      if (o.tfGroupPin || !tapsTo(l)) return;
      let x, y, w, h, on;
      if (isDot(l)) {
        if (!o.fillOpacity || !l._map || !paneShown((o.renderer && o.renderer.options.pane) || o.pane || "overlayPane")) return;
        const p = map.latLngToContainerPoint(l.getLatLng());
        x = p.x; y = p.y; w = h = o.side || 22; on = !!o.on;
      } else if (l instanceof L.Marker) {
        if (!l._icon || o.tfYou || o.draggable || o.opacity === 0 || !paneShown(o.pane || "markerPane")) return;
        const el = l._icon.matches(PIN) ? l._icon : l._icon.querySelector(PIN);
        if (!el || l._icon.querySelector(".ps-pin")) return;   // (the searched place's pin: on top, as it is)
        on = el.classList.contains("on") || !!el.closest(".on");
        const r = el.getBoundingClientRect(), s = l._tfShift;
        if (r.width) { x = (r.left + r.right) / 2 - box.left - (s ? s.x : 0); y = (r.top + r.bottom) / 2 - box.top - (s ? s.y : 0); w = r.width; h = r.height; }
        else {   // the flat map out of sight (under native 3D): its spot and the pin's usual size
          const p = map.latLngToContainerPoint(l.getLatLng());
          x = p.x; y = p.y; w = h = SIZE[["sm", "big"].find((c) => el.classList.contains(c))] || 30;
        }
      } else return;
      if (V) {
        const at = map.latLngToContainerPoint(l.getLatLng()), p = V.to(at), r = 15;   // r: half a pin, so one at the edge isn't in a group off the screen
        if (!p || p.x < -r || p.y < -r || p.x > V.W + r || p.y > V.H + r || (seen && !seen.contains(l.getLatLng()))) return;
        const d = V.drawn(p.k);
        out.push({ l, x: p.x, y: p.y, w: w * d, h: h * d, on, at });
        return;
      }
      if (x < -pad || y < -pad || x > size.x + pad || y > size.y + pad) return;
      out.push({ l, x, y, w, h, on });
    });
    return out;
  }

  const touched = new Set();   // layers moved or hidden now
  const groupLayer = L.layerGroup();
  let groupAt = new Map();   // where each group's pin (by its sig) was last put
  let groupSig = "", fan = new Set();   // groups opened in a ring (by their members), until the next zoom
  const sigOf = (items, m) => m.map((i) => { const a = items[i].l.getLatLng(); return a.lat.toFixed(6) + "," + a.lng.toFixed(6); }).sort().join(";");
  function place(l, shift, hide, near) {
    const r2 = (v) => Math.round(v * 2) / 2;   // (half pixels: no resend to native 3D for rounding noise)
    const s = shift && (Math.abs(shift.dx) > 0.5 || Math.abs(shift.dy) > 0.5) ? L.point(r2(shift.dx), r2(shift.dy)) : null;
    const same = (l._tfShift ? s && s.x === l._tfShift.x && s.y === l._tfShift.y : !s) && !!l._tfHide === !!hide && !!l._tfNear === !!near;
    if (s || hide || near) touched.add(l); else touched.delete(l);
    if (same) return false;
    l._tfShift = s; l._tfHide = !!hide; l._tfNear = !!near;
    if (l instanceof L.Marker) {
      if (l._icon) { l._icon.classList.toggle("tf-grouped", !!hide); l._icon.classList.toggle("tf-near", !!near); }
      if (l._map) l.update();
      tipFollow(l, s, hide);
    } else { if (l._map) l.redraw(); tipFollow(l, s, hide); }   // (a snow station's depth: it stayed over the count pin its pin had gone into, Japan pass 2026-12-22)
    return true;
  }
  // A pin's name tag (a group ride's rider names) moves with its pin, and hides with it in a count pin, so names never
  // pile up on the real spot while the pins sit side by side (ADV bug hunt G6, 2026-12-17).
  function tipFollow(l, s, hide) {
    const t = l.getTooltip && l.getTooltip();
    if (!t || !t.options || t.options.sticky) return;   // (sticky: at the mouse, not the pin)
    if (!l._tfTipOff) l._tfTipOff = L.point(t.options.offset || [0, 0]);
    t.options.offset = s ? l._tfTipOff.add(s) : l._tfTipOff;
    if (hide) { if (l.isTooltipOpen && l.isTooltipOpen()) l.closeTooltip(); }
    else if (t.options.permanent && l._map && l.openTooltip && !(l.isTooltipOpen && l.isTooltipOpen())) l.openTooltip();
    else if (l._map && t.update) t.update();
  }
  // Where each pin goes: items as for clusters; fan: the groups opened in a ring (by sig), sig(members) names a group.
  // Returns want[i] (null, { shift: { dx, dy }, near } or { hide }) and the groups' pins to show ({ g, sig }).
  // items.avoid: the map's own buttons ({ x, y, w, h, left }, middle and size; buttons() below). A pin, a pair, a count pin or
  // an open ring that would sit under one goes just beside it, all of it together (alex 2026-12-23, iPhone native 3D in
  // Fishing at Squamish: a pin half under Key). One that would then touch another pin joins it, as any two that touch.
  const NUDGE = 220;   // never further than this from its spot (a full ring over a button; in Japan, My location right under Japanese)
  function layout(items, fan, sig) {
    const avoid = items.avoid || [];
    items.join = [];
    let r = arrange(items, fan, sig);
    if (!avoid.length) return r;
    // (against the buttons a pin is as big as it's drawn, without native 3D's extra room)
    const rx = items.room || 1, ry = items.roomY || rx, G = 4;
    for (let round = 0; round < 6; round++) {
      const units = r.comps.map((m) => {
        const s = r.shown.find((q) => q.g.all === m), boxes = [];
        for (const i of m) {
          const w = r.want[i], d = (w && w.shift) || { dx: 0, dy: 0 };
          if (!(w && w.hide)) boxes.push({ x: items[i].x + d.dx, y: items[i].y + d.dy, w: items[i].w, h: items[i].h });
        }
        if (s) { const k = GROUP * (items.drawn ? items.drawn(s.g.y) : 1); boxes.push({ x: s.g.x, y: s.g.y, w: k * rx, h: k * ry }); }
        // How far it goes: up, or towards the middle of the screen, whichever is nearer; from under Japanese (a.down) straight
        // down, or sideways when another button is in the way: never up into the row at the top, never down behind the sheet,
        // and not sideways under Skiing's colour keys without a need. Each way goes on until it's clear of every button, so a pin between two never goes back and forth.
        const under = (b, a, dx, dy) => { const w = (a.w + b.w / rx) / 2 + G - Math.abs(b.x + dx - a.x), h = (a.h + b.h / ry) / 2 + G - Math.abs(b.y + dy - a.y); return w > 0.01 && h > 0.01; };
        const hit = avoid.filter((a) => boxes.some((b) => under(b, a, 0, 0))), top = hit.some((a) => a.down);
        const far = (sx, sy) => {
          let t = 0;
          for (let k = 0; k < 6 && t <= NUDGE; k++) {
            let more = 0;
            for (const a of avoid) for (const b of boxes) if (under(b, a, sx * t, sy * t)) {
              if (sy && (sy > 0) !== !!a.down) return Infinity;
              more = Math.max(more, sx ? (a.w + b.w / rx) / 2 + G - sx * (b.x + sx * t - a.x) : (a.h + b.h / ry) / 2 + G - sy * (b.y + sy * t - a.y));
            }
            if (!more) return t;
            t += more;
          }
          return Infinity;
        };
        let d = null;
        if (hit.length) {
          const sx = hit[hit.length - 1].left ? 1 : -1, sy = top ? 1 : -1, v = far(0, sy), h = far(sx, 0);
          d = Math.min(v, h) > NUDGE ? null : v <= (top ? NUDGE : h) ? [0, sy * v] : [sx * h, 0];
        }
        if (d) for (const b of boxes) { b.x += d[0]; b.y += d[1]; }
        return { m, s, d, boxes };
      });
      const moved = units.filter((u) => u.d), join = [];
      if (!moved.length) return r;
      const touch = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + GAP && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + GAP;
      if (round < 5) for (const u of moved) for (const v of units) if (v !== u && u.boxes.some((a) => v.boxes.some((b) => touch(a, b)))) join.push([u.m[0], v.m[0]]);
      if (join.length) { items.join.push(...join); r = arrange(items, fan, sig); continue; }
      for (const { m, s, d } of moved) {
        for (const i of m) {
          const w = r.want[i], q = (w && w.shift) || { dx: 0, dy: 0 };
          if (!(w && w.hide)) r.want[i] = { ...(w || {}), shift: { dx: q.dx + d[0], dy: q.dy + d[1] } };
        }
        if (s) { s.g.x += d[0]; s.g.y += d[1]; }
      }
      // (looked at again: a ring moved off one side of a button can bring another of its pins under it)
    }
    return r;
  }
  // The buttons that float over the map's ground, on the box of the map given: Key (each sport's own), My location and, in
  // Japan on a phone, Japanese (japanese.js; a snow depth pin sat half under it at Niseko, phone test 7, 2027-01-01). (The
  // row at the top is left out: a pin there would have to go too far from its spot.)
  const BUTTONS = "details.legend > summary, .fs-keybtn, .hk-keybtn, .hn-keybtn, .mt-keybtn, .map-tools #locate, .leaflet-container > #jpBtn";   // (My location: on a computer it's in the row at the top)
  function buttons(box) {
    const out = [];
    for (const el of document.querySelectorAll(BUTTONS)) {
      const r = (el.closest("details:not([open])") || el).getBoundingClientRect();
      if (!r.width) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || (el.id === "locate" && cs.position !== "fixed")) continue;
      const x = (r.left + r.right) / 2 - box.left, down = el.id === "jpBtn";   // (down: the row at the top is right above it)
      out.push({ x, down, y: (r.top + r.bottom) / 2 - box.top, w: r.width, h: r.height, left: x < box.width / 2 });
    }
    return out;
  }
  window.tfPinButtons = buttons;
  function arrange(items, fan, sig) {
    const { moves, groups, comps } = clusters(items), want = items.map(() => null), shown = [];
    items.forEach((it, i) => { const m = moves[i]; if (m && m.g == null) want[i] = { shift: m, near: true }; });
    for (const g of groups) {
      const key = sig(g.members);
      if (fan.has(key)) { for (const [i, s] of ring(items, g.members, g.x, g.y)) want[i] = { shift: s, near: true }; continue; }
      // The open pin stays shown, the group's pin (the others) beside it.
      const open = g.members.filter((i) => items[i].on), rest = g.members.filter((i) => !items[i].on);
      for (const i of rest) want[i] = { hide: true };
      if (open.length) {
        const half = (items[open[0]].w + GROUP * (items.room || 1) * (items.drawn ? items.drawn(g.y) : 1)) / 4 + GAP / 2;
        // (two or more open pins, as a saved tour's lifts: in a row to the left, none on top of another)
        let edge = g.x - half + items[open[0]].w / 2;
        open.forEach((i) => { const w = items[i].w; edge -= w; want[i] = { shift: { dx: edge + w / 2 - items[i].x, dy: g.y - items[i].y }, near: true }; edge -= GAP; });
        if (rest.length < 2) { rest.forEach((i) => { want[i] = { shift: { dx: g.x + half - items[i].x, dy: g.y - items[i].y }, near: true }; }); continue; }
        g.x += half; g.n = rest.length; g.members = rest;
      }
      shown.push({ g, sig: key });
    }
    // Pins that don't touch but whose 40 px tap areas would: each taps only to its own edge, so a tap on one pin's
    // picture never opens the other (drawn later, on top).
    const TAP = 40;
    items.forEach((a, i) => {
      if (want[i]) return;
      for (let j = 0; j < items.length; j++) {
        if (j === i || (want[j] && want[j].hide)) continue;
        const b = items[j];
        if (Math.abs(a.x - b.x) < TAP && Math.abs(a.y - b.y) < TAP) { want[i] = { near: true }; break; }
      }
    });
    return { want, shown, comps };
  }
  window.tfPinLayout = layout;
  // A red closure pin (closures.js) inside a group (alex 2026-12-26, "Yes, add the red mark": zoomed out, a closed park
  // went into a plain count pin with the parking and gates round it, so nothing on the map said so): the count pin wears
  // the closure pin's own red sign on its corner. Asked for a pin's element, on the flat map and the web 3D map alike.
  const SHUT = ".cl-pin.bad", isShut = (el) => !!el && (el.matches(SHUT) || !!el.querySelector(SHUT));
  window.tfPinShut = isShut;
  const groupName = (n, shut) => t(shut ? `${n} places close together, with a closure notice` : `${n} places close together`);
  window.tfPinGroupName = groupName;
  // The group's pin (the count), its html. Native 3D draws the same, mark and all (native-pins.js look).
  const groupHtml = (n, shut) => { const h = countHtml(n); return shut ? h.replace(/<\/div>\s*$/, `<i class="tf-shut">${window.tfLine ? window.tfLine("⚠", 12) : "!"}</i></div>`) : h; };
  const countHtml = (n) => { const t = n > 99 ? "99+" : String(n); return window.tfPin ? window.tfPin(t, { c: "#1c1c1e", size: "big", cls: "tf-pin-group" }) : `<div class="tf-pin big tx tf-pin-group">${t}</div>`; };
  window.tfPinGroupHtml = groupHtml;
  // The planned points' numbers, on the flat map or (V) where native 3D shows them. moved: their markers now off their spot.
  let labelled = new Set();
  function layLabels(V) {
    const on = [];
    map.eachLayer((l) => {
      if (!(l instanceof L.Marker) || !l.options.tfLabel || !l._icon) return;
      if (l.dragging && l.dragging._draggable && l.dragging._draggable._moving) return;   // (under the finger)
      const at = map.latLngToContainerPoint(l.getLatLng()), el = l._icon.firstElementChild || l._icon, n = l._icon.textContent.trim().length;
      if (!V) { on.push({ l, at, x: at.x, y: at.y, w: el.offsetWidth || 8 * n + 16, h: el.offsetHeight || 24 }); return; }
      const p = V.to(at), k = p && V.drawn(p.k);
      // (native 3D's own picture of it, NativeTools: 12 pt bold in a white box; room for the ground's heights)
      if (p) on.push({ l, at, x: p.x, y: p.y, w: (7.5 * n + 14) * k * VIEW_ROOM, h: 22 * k * (VIEW_ROOM + TILT_ROOM * V.tilt) });
    });
    // Native 3D turned or zoomed: numbers still apart where they were last put stay there (each move of one sends native 3D
    // the tool's lines again).
    if (V && labelled.size) {
      const hits = (at) => at.some((a, i) => at.some((b, j) => j > i && Math.abs(a.x - b.x) < (on[i].w + on[j].w) / 2 && Math.abs(a.y - b.y) < (on[i].h + on[j].h) / 2));
      const was = on.map((o) => (o.l._tfShift && V.to(o.at.add(o.l._tfShift))) || o);
      if (hits(on) && !hits(was) && was.every((w, i) => Math.hypot(w.x - on[i].x, w.y - on[i].y) < 60)) return false;
    }
    const now = new Set();
    let changed = false;
    labelSpread(on).forEach((d, i) => {
      const { l, at, x, y } = on[i], was = l._tfShift;
      let s = Math.abs(d.dx) > 0.5 || Math.abs(d.dy) > 0.5 ? L.point(Math.round(d.dx), Math.round(d.dy)) : null;
      if (s && V) {
        const to = { x: x + d.dx, y: y + d.dy }, q = was && V.to(at.add(was));
        s = q && Math.abs(q.x - to.x) < 3 && Math.abs(q.y - to.y) < 3 ? was : V.from(to).subtract(at).round();   // (kept while within 3 px: not sent again)
      }
      if (s) now.add(l);
      if (s ? was && s.x === was.x && s.y === was.y : !was) return;
      l._tfShift = s; l.update(); changed = true;
    });
    for (const l of labelled) if (!now.has(l) && l._tfShift && !on.some((o) => o.l === l) && !(l.dragging && l.dragging._draggable && l.dragging._draggable._moving)) { l._tfShift = null; if (l._map) l.update(); }
    labelled = now;
    return changed;
  }
  function run() {
    timer = 0;
    if (!map._loaded) return;
    const V = nativeView(), items = onScreen(V);
    layLabels(V);
    // Under the phones' native 3D the pins are laid out on the flat map, at the whole zoom nearest the native map's (which
    // shows them up to 1.4x closer together between whole zooms, and tilted): room for that, or the native map hid one
    // of two pins put side by side (alex 2026-12-13, iPhone at Brandywine: the club's pin went as he zoomed in).
    // (the group's pin too: items.room)
    laidNative = nativeOpen();
    // Its tilt and turn known (nativeView): laid out on its own screen instead, then put back on the flat map.
    if (V) { items.room = VIEW_ROOM; items.roomY = VIEW_ROOM + TILT_ROOM * V.tilt; items.drawn = (y) => V.drawn(V.kAt(y)); items.cell = 128; for (const it of items) { it.w *= items.room; it.h *= items.roomY; } }
    else if (laidNative) { items.room = NATIVE_ROOM; for (const it of items) { it.w *= NATIVE_ROOM; it.h *= NATIVE_ROOM; } }
    items.avoid = buttons(V ? { left: 0, top: 0, width: V.W } : map.getContainer().getBoundingClientRect());
    // (a pin already within 3 px of its place stays there: a small move doesn't send native 3D every pin again)
    const still = (p, to) => { const q = V.to(p); return !!q && Math.abs(q.x - to.x) < 3 && Math.abs(q.y - to.y) < 3; };
    const { want: w, shown: sh } = layout(items, fan, (m) => sigOf(items, m));
    if (V) {
      w.forEach((x, i) => {
        if (!x || !x.shift) return;
        const it = items[i], to = { x: it.x + x.shift.dx, y: it.y + x.shift.dy }, p = V.from(to), was = it.l._tfShift;
        x.shift = was && still(it.at.add(was), to) ? { dx: was.x, dy: was.y } : { dx: p.x - it.at.x, dy: p.y - it.at.y };
      });
      for (const { g, sig } of sh) {
        const was = groupAt.get(sig), q = was && map.latLngToContainerPoint(was), p = q && still(q, g) ? q : V.from(g);
        g.x = p.x; g.y = p.y;
      }
    }
    groupAt = new Map(sh.map(({ g, sig }) => [sig, map.containerPointToLatLng([g.x, g.y])]));
    const want = new Map();
    w.forEach((x, i) => { if (x) want.set(items[i].l, x); });
    const shown = sh.map((s) => ({ ...s, items }));
    // Where the pins sit now, for the names beside them (nameAt).
    laidFor = viewOf();
    laidTips = V ? [] : items.filter((it, i) => !(w[i] && w[i].hide) && it.l.getTooltip && it.l.getTooltip()).map((it) => it.l);
    laid = V ? [] : items.map((it, i) => ({ x: it.x + (w[i] && w[i].shift ? w[i].shift.dx : 0), y: it.y + (w[i] && w[i].shift ? w[i].shift.dy : 0), w: it.w, h: it.h, hide: !!(w[i] && w[i].hide) })).filter((b) => !b.hide)
      .concat(sh.map(({ g }) => ({ x: g.x, y: g.y, w: GROUP, h: GROUP })));
    let changed = false;
    for (const l of [...touched]) if (!want.has(l) || !l._map) changed = place(l, null, false, false) || changed;
    for (const [l, w] of want) changed = place(l, w.shift, w.hide, w.near) || changed;
    drawGroups(shown);
    window.dispatchEvent(new Event("tf:pins-laid"));   // jp-resorts.js places its names
    if (changed) window.dispatchEvent(new Event("tf:pins-spread"));   // native-pins.js sends them again
  }
  // One pin with the count for each group, where its pins are; a tap zooms in until they come apart.
  function drawGroups(shown) {
    // Made again when anything about a group changes: its pins, its count (an open pin beside it), where it sits, the zoom.
    const sig = map.getZoom() + "#" + shown.map((s) => `${s.sig}:${s.g.n}:${Math.round(s.g.x)},${Math.round(s.g.y)}`).join("|");
    if (shown.length && !map.hasLayer(groupLayer)) groupLayer.addTo(map);
    if (sig === groupSig) return;
    groupSig = sig;
    groupLayer.clearLayers();
    for (const { g, sig: key, items } of shown) {
      const lls = g.members.map((i) => items[i].l.getLatLng()), b = L.latLngBounds(lls), at = map.containerPointToLatLng([g.x, g.y]);
      const shut = g.members.some((i) => isShut(items[i].l._icon)), html = groupHtml(g.n, shut);
      const m = L.marker(at, { icon: L.divIcon({ className: "", html, iconSize: [34, 34], iconAnchor: [17, 17] }), keyboard: true, zIndexOffset: 700,
        title: groupName(g.n, shut), tfSub: shut ? "Includes a closure notice: zoom in to see each one" : "Zoom in to see each one",
        tfName: groupName(g.n), tfGroupPin: true,   // (tfName: native 3D writes a pin's name on the map, so the short one; the closure is on its card)
        tfGroup: [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map((v) => Math.round(v * 1e5) / 1e5) });
      m.on("click", (e) => { L.DomEvent.stopPropagation(e); open(g, key, at); });
      groupLayer.addLayer(m);
    }
  }
  function open(g, key, at) {
    const native = nativeOpen();
    const z = map.getZoom(), to = Math.min(map.getMaxZoom(), Math.ceil(z + g.zoom + 0.25));
    // (the phones' native 3D map moves itself: there the ring opens on the flat map's pins it shows)
    if (native || !isFinite(g.zoom) || to <= z) { fan.add(key); run(); return; }
    map.flyTo(at, to, { duration: 0.5 });
  }

  let timer = 0, laidNative = false, since = 0;
  const soon = () => { if (!timer) { since = performance.now(); timer = setTimeout(run, 30); } };
  // Layers come and go in bursts (a sport's files coming in, a pan bringing a square of pins): laid out once the burst
  // has settled for 80 ms, and at most about 380 ms after its first change. Each layout reads every pin's place from the
  // page, which makes the browser work out the whole page's layout: Skiing's start ran it 10 times (0.69 s with the
  // processor 4x slower, 2026-12-19, the daily report's slow "App ready"); now about half that work.
  const churn = () => { const n = performance.now(); if (!timer) since = n; clearTimeout(timer); timer = setTimeout(run, n - since > 300 ? 0 : 80); };
  map.on("zoomstart", () => { fan = new Set(); });
  map.on("zoomend viewreset moveend resize", soon);
  map.on("layeradd layerremove", (e) => {
    const l = e.layer;
    if (!l || !l.options || l.options.tfGroupPin || !(l instanceof L.Marker || isDot(l))) return;
    churn();
    if (e.type === "layeradd" && !l._tfMoveOn) { l._tfMoveOn = true; l.on("move", soon); }   // a pin moved in place (setLatLng)
  });
  // Key and My location ride on the phone's sheet, and Key goes up as it opens: pins beside them follow once they've settled.
  document.addEventListener("transitionend", (e) => { if (e.propertyName === "bottom" && e.target.matches && e.target.matches(".leaflet-bottom, #locate")) soon(); });
  document.addEventListener("toggle", (e) => { if (e.target.matches && e.target.matches("details.legend")) soon(); }, true);
  // (Fishing's, Hiking's, Hunting's and Adventure moto's Key is a button with its box under it: no toggle event)
  document.addEventListener("click", (e) => { if (e.target.closest && e.target.closest(".fs-keybtn, .hk-keybtn, .hn-keybtn, .mt-keybtn")) soon(); }, true);
  // A sport picked or a Layers switch (panes shown or hidden with no layer change).
  ["tf:sport", "tf:ski-layers", "tf:jp-btn"].forEach((ev) => window.addEventListener(ev, soon));

  // A resort's name that would sit on a pin or another name goes just above, below or beside it instead (Hakuba, 2026-12-22: the
  // names of Happo One, Goryu and Tsugaike covered the onsen pins beside their lifts). b: its box { x, y, w, h } (middle and
  // size), kept: the boxes already there. Returns how far to move it, [right, down] ([0, 0]: it fits where it is), or null: no room.
  const NAME_AT = [];   // the nearest first; straight up or down before sideways
  for (const dx of [0, -22, 22, -44, 44]) for (const dy of [0, -14, 14, -26, 26, -38, 38]) NAME_AT.push([dx, dy]);
  NAME_AT.sort((a, b) => Math.hypot(a[0] * 1.5, a[1]) - Math.hypot(b[0] * 1.5, b[1]));
  // was: where it is now, kept while there's still room (a map being turned: no jumping about).
  function nameAt(b, kept, gap = 4, was = null) {
    const free = (dx, dy) => !kept.some((k) => Math.abs(k.x - b.x - dx) < (k.w + b.w) / 2 + gap && Math.abs(k.y - b.y - dy) < (k.h + b.h) / 2 + gap);
    if (was && free(was[0], was[1])) return was;
    for (const [dx, dy] of NAME_AT) if (free(dx, dy)) return [dx, dy];
    return null;
  }
  let laid = [], laidTips = [], laidFor = "";
  const viewOf = () => { const c = map.getCenter(); return `${map.getZoom()},${c.lat},${c.lng},${map.getBearing ? map.getBearing() : 0}`; };

  window.tfPinSpread = {
    nameAt,
    // The flat map's pins as they sit now, and the labels that stay by them (a snow station's depth); null when they
    // aren't laid out for this view yet (tf:pins-laid says when).
    boxes() {
      if (timer || laidFor !== viewOf()) return null;
      const mr = map.getContainer().getBoundingClientRect(), tips = [];
      for (const l of laidTips) {
        const t = l.getTooltip(), el = t && t.options.permanent && l.isTooltipOpen && l.isTooltipOpen() && t.getElement(), b = el && el.getBoundingClientRect();
        if (b && b.width) tips.push({ x: (b.left + b.right) / 2 - mr.left, y: (b.top + b.bottom) / 2 - mr.top, w: b.width, h: b.height });
      }
      return laid.concat(tips);
    },
    run,
    // Where a pin is shown (its spot a few pixels over when it sits beside another), for native 3D.
    spot(l) {
      const s = l && l._tfShift, a = l.getLatLng();
      if (!s || !map._loaded) return a;
      return map.containerPointToLatLng(map.latLngToContainerPoint(a).add(s));
    },
    hidden: (l) => !!(l && l._tfHide),
    view: nativeView,   // native 3D's own screen (native-pins.js: names left out where they'd sit on a pin)
    // Laid out again now if native 3D opened or closed since the last layout (native-pins.js, before it sends the pins;
    // and a move of the flat map after native 3D closes), so the first pins sent get native 3D's room.
    // (a layout still waiting runs now: native 3D reads the pins right after, and must get them spread; Fable review)
    fresh() { if (timer || nativeOpen() !== laidNative) { clearTimeout(timer); run(); } },
  };
  soon();
})();
