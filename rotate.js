// Turning the map (alex, 2026-10-17: "make it so we can rotate the map"). The turning itself is map-turn.js
// (our own, loaded just before this file); this adds what the app needs on top:
// - a twist with two fingers on a phone, only once it's clearly a twist (a pinch to zoom never turns the map a bit, even
//   when the fingers drift round as they spread);
// - right-drag, or Ctrl+drag, with a mouse: the map turns with the pointer around the middle of the map;
// - a compass button under the zoom buttons: its needle points north, a tap turns the map back to north up.
//   On a phone it only shows while the map is turned (or in Ride mode). In Ride mode navigate.js uses it to switch
//   between north up and facing the way you're going (tfRotate.onCompass);
// - our own panes (map.createPane) turn with the map, and pins and labels added to them go into a twin pane that
//   doesn't turn, so names stay level and pins stay upright and in place.
// The map fires "rotatestart" and "rotateend" around a turn made by the person ({ user: true }).

// When the button goes up where the page never hears it (over the browser's own right-click menu, another window,
// after switching apps mid-drag), the map's drag stayed on and the map followed the pointer with no button held
// (alex, 2026-10-18: "the map stick to my cursor and the map move without clicking"). The next move with no button
// down, a new press, or the window losing focus now ends it.
(() => {
  "use strict";
  if (!window.L || !L.Draggable) return;
  const Drag = L.Draggable.prototype, dragMove = Drag._onMove, dragDown = Drag._onDown;
  Drag._onMove = function (e) {
    if (e.type === "mousemove" && e.buttons === 0 && L.Draggable._dragging === this) { this.finishDrag(true); return; }
    dragMove.call(this, e);
  };
  Drag._onDown = function (e) {
    let was = L.Draggable._dragging;
    if (was === this && this._tfMouse && e.type === "mousedown") { this.finishDrag(true); was = null; }   // its release was missed
    dragDown.call(this, e);
    if (was !== this && L.Draggable._dragging === this) this._tfMouse = e.type === "mousedown";   // (a pen's drag also sends a mousedown)
  };
  window.addEventListener("blur", () => { if (L.Draggable._dragging) L.Draggable._dragging.finishDrag(true); });

  // The glide after letting go of a drag works out the finger's speed from its last moves. Leaflet timed each move
  // when the page got round to it, so after the page froze for a moment mid-drag (loading or drawing trails), all the
  // moves made during the freeze arrived together and looked like one very fast flick: the map flew far past the
  // finger (alex, 2026-10-23: "it lags and jumps somewhere else"). The time the phone stamped on each touch is used
  // instead, so a freeze changes nothing, and the glide has a top speed in case a phone's stamps are off.
  const dragUp = Drag._onUp;
  Drag._onUp = function (e) { this._tfUpAt = e && e.timeStamp; dragUp.call(this, e); };
  if (!L.Map.Drag) return;
  L.Map.mergeOptions({ inertiaMaxSpeed: 1500 });
  const stamp = (e) => (e && e.timeStamp > 0 ? e.timeStamp : performance.now());
  const MapDrag = L.Map.Drag.prototype;
  MapDrag._onDrag = function (e) {
    if (this._map.options.inertia) {
      const time = this._lastTime = stamp(e && e.originalEvent), pos = this._lastPos = this._draggable._absPos || this._draggable._newPos;
      this._positions.push(pos); this._times.push(time);
      this._prunePositions(time);
    }
    this._map.fire("move", e).fire("drag", e);
  };
  MapDrag._onDragEnd = function (e) {   // Leaflet's, with the touch's own times
    const map = this._map, o = map.options;
    map.fire("dragend", e);
    if (o.inertia && !e.noInertia && this._times.length > 1) this._prunePositions(this._draggable._tfUpAt > 0 ? this._draggable._tfUpAt : performance.now());
    const secs = this._times.length > 1 ? (this._lastTime - this._times[0]) / 1000 : 0;
    if (!o.inertia || e.noInertia || secs < 0.008) { map.fire("moveend"); return; }   // held still before letting go, or too little to tell
    const ease = o.easeLinearity, v = this._lastPos.subtract(this._positions[0]).multiplyBy(ease / secs), speed = v.distanceTo([0, 0]);
    const top = Math.min(o.inertiaMaxSpeed, speed), secsOut = top / (o.inertiaDeceleration * ease);
    let offset = v.multiplyBy(top / speed).multiplyBy(-secsOut / 2).round();
    if (!offset.x && !offset.y) { map.fire("moveend"); return; }
    offset = map._limitOffset(offset, o.maxBounds);
    L.Util.requestAnimFrame(() => map.panBy(offset, { duration: secsOut, easeLinearity: ease, noMoveStart: true, animate: true }));
  };
})();

// A drawing canvas taken off the map with a redraw still waiting (the last pin of a layer switched off) kept that request
// for good, so once back on the map it never asked for another: pins switched on again stayed invisible until the map
// moved. And a redraw that still came through had nothing to draw on ("this._ctx.save", phone test 2026-12-21).
(() => {
  "use strict";
  if (!window.L || !L.Canvas) return;
  const { _destroyContainer: gone, _redraw: redraw } = L.Canvas.prototype;
  L.Canvas.include({
    _destroyContainer() { gone.call(this); this._redrawRequest = null; },
    _redraw() { if (this._ctx) redraw.call(this); else this._redrawRequest = null; }
  });
})();

// ---------- a line layer with nothing to draw holds no picture ----------
// Each line layer is a canvas about 2.5 times the screen, 16 MB on a big iPhone, and it kept that memory with nothing on
// it: in Skiing at Revelstoke 4 of the 10 had nothing there (a tester's page closed 6 times there on 2026-12-28 UTC, in the
// flat map). It goes to 1 px once none of its lines come near the screen for 2 s (_tfBlank), and gets its full size back
// just before the first one is drawn, in the same step, so nothing shows late. Its size on the page stays, for taps.
(() => {
  "use strict";
  if (!window.L || !L.Canvas) return;
  const { _update: update, _redraw: redraw, _destroyContainer: gone } = L.Canvas.prototype;
  const hasLines = (r) => {
    for (let o = r._drawFirst; o; o = o.next) { const b = o.layer._pxBounds; if (!b || !b.min || b.intersects(r._bounds)) return true; }
    return false;
  };
  const BLANK_AFTER = 2000;   // ms with nothing to draw: a pan back and forth past the last lift made the phone set the memory aside anew each time
  const settle = (r) => {
    r._tfBlank = !hasLines(r);
    if (!r._tfBlank) { clearTimeout(r._tfBlankT); r._tfBlankT = 0; return; }
    if (r._container.width > 1 && !r._tfBlankT) r._tfBlankT = setTimeout(() => {
      r._tfBlankT = 0;
      if (r._container && r._bounds && !hasLines(r)) { r._tfBlank = true; r._container.width = r._container.height = 1; }
    }, BLANK_AFTER);
  };
  L.Canvas.include({
    _update() {
      if (this._map._animatingZoom && this._bounds) return;   // as Leaflet's own
      const c = this._container, small = !this._tfSized || c.width <= 1;   // (a new one never takes the full size for nothing)
      this._tfSized = true;
      L.Renderer.prototype._update.call(this);
      settle(this);
      if (!this._tfBlank || !small) { update.call(this); return; }
      const size = this._bounds.getSize();
      L.DomUtil.setPosition(c, this._bounds.min);
      if (c.width > 1) c.width = c.height = 1;
      clearTimeout(this._tfBlankT); this._tfBlankT = 0;
      c.style.width = size.x + "px"; c.style.height = size.y + "px";
      this.fire("update");   // its lines are worked out again: _redraw below gives it its size if one comes near
    },
    _redraw() {
      if (!this._ctx || !this._bounds) { redraw.call(this); return; }
      settle(this);
      const c = this._container;
      if (c.width <= 1) {
        if (this._tfBlank) { this._redrawRequest = this._redrawBounds = null; return; }
        const k = L.Browser.retina ? 2 : 1, size = this._bounds.getSize(), at = this._bounds.min;
        c.width = k * size.x; c.height = k * size.y;
        this._ctx.scale(k, k); this._ctx.translate(-at.x, -at.y);
        this._redrawBounds = null;   // all of it, not only the part that changed
      }
      redraw.call(this);
    },
    _destroyContainer() { clearTimeout(this._tfBlankT); this._tfBlankT = 0; this._tfSized = false; gone.call(this); }
  });
})();

(() => {
  "use strict";
  if (!window.L || !L.Map.prototype.setBearing) return;   // map-turn.js didn't load: the map just doesn't turn
  const TWIST_DEG = 12;   // two fingers must turn this far before the map starts turning with them
  const PINCH_LOCK = 1.25;   // ...and before the pinch has zoomed by this much (in or out), or it's a zoom and never turns
  const PINCH_START = Math.log(1.05);   // fingers must spread or close 5% before the map starts to zoom
  const TILT_STEP = 6;   // both fingers moved up at least this far: a tilt is starting, so no zoom yet
  const TILT_SPREAD = Math.log(1.25);   // fingers spreading or closing more than 25% while going up are a pinch
  const TILT_PX = 36;   // two fingers slid up this far together (or a right-drag up) is a tilt: 3D opens (map3d.js tfTilt3d)

  const norm = (d) => ((d % 360) + 540) % 360 - 180;   // -180..180
  window.tfRotate = { onCompass: null };

  // ---------- panes: ours turn with the map, the pins and labels in them don't ----------
  const createPane = L.Map.prototype.createPane;
  const layerPane = L.Layer.prototype.getPane;
  L.Marker.include({
    getPane(name) {
      const p = layerPane.call(this, name), map = this._map;
      if (!p || !map || !map._rotatePane || p.parentNode !== map._rotatePane) return p;
      const twin = (name ? this.options[name] || name : this.options.pane) + "Pins";
      if (!map.getPane(twin)) {
        const t = createPane.call(map, twin, map._norotatePane);
        t.style.zIndex = p.style.zIndex; t.style.pointerEvents = p.style.pointerEvents;
      }
      return map.getPane(twin);
    },
  });

  // ---------- trail lines: redrawn while turning only when a corner of the screen would go past their canvas ----------
  // Their canvases turn with the map anyway; the redraw only fills in the corners that come into view. Each redraw costs
  // a frame or more on a phone (alex, 2026-10-18: "when you zoom and rotate it lag"), so it only happens once a corner
  // of the screen is about to leave the canvas, and then draws a canvas wide enough for the screen at any angle, so
  // that one turn needs it once at most. The next pan or zoom goes back to the usual size.
  // Not while a pinch is zooming the map (alex, 2026-10-18: "it is weird when you zoom in and out"): the lines are still
  // worked out for the zoom the pinch started at, so a redraw then drew them at that old size over a map that was
  // already bigger or smaller, bunched up or spread out, until the pinch ended. The redraw at the end fills the corners.
  const covers = (map, b) => {
    const s = map.getSize();
    return [[0, 0], [s.x, 0], [0, s.y], [s.x, s.y]].every((c) => b.contains(map.containerPointToLayerPoint(c)));
  };
  const rendererEvents = L.Renderer.prototype.getEvents, rendererUpdate = L.Renderer.prototype._update;
  L.Renderer.include({
    getEvents() {
      const ev = rendererEvents.call(this);
      if (ev.rotate) {
        const update = ev.rotate;
        ev.rotate = this._turnLater || (this._turnLater = L.Util.throttle(function () {
          const map = this._map;
          if (!map || map._animatingZoom || map.getZoom() !== this._zoom || (map.touchGestures && map.touchGestures._zooming)) return;
          if (this._bounds && covers(map, this._bounds)) return;
          this._wide = true;
          try { update.call(this); } finally { this._wide = false; }
        }, 100, this));
      }
      return ev;
    },
    _update() {
      rendererUpdate.call(this);
      const map = this._map;
      if (!this._wide || !map || !map._rotate) return;
      const s = map.getSize(), half = Math.ceil(Math.hypot(s.x, s.y) / 2 + Math.max(s.x, s.y) * 0.1);
      const c = map.containerPointToLayerPoint(s.divideBy(2)).round();
      this._bounds = L.bounds(c.subtract([half, half]), c.add([half, half]));
      this._topLeft = map.layerPointToLatLng(this._bounds.min);
    },
  });

  // ---------- trail lines during a zoom: drawn again at the zoom of the moment ----------
  // Leaflet draws the lines once and stretches that picture until the zoom ends: pinching in turned the trails into fat
  // blurry bands, and zooming out left lines and map covering different parts of the screen, so the trails seemed to
  // float over the map (alex's recording 2026-12-22, MTB at Whistler: "The trails are floating in 2d and slow to load").
  // Now they are drawn again during the pinch each time it has zoomed by REDRAW_AT, or once the fingers hold still, and
  // for the snap at the end they are drawn for where it lands and slide there with the map. Both leave the phone time
  // to follow the fingers: after a redraw, REDRAW_REST times as long as it took goes by before the next one.
  // Only while that is quick: with so many lines that drawing them takes longer than REDRAW_MAX (SNAP_MAX for the slide,
  // which has 250 ms), the phone keeps Leaflet's stretched picture rather than stop following the fingers.
  const REDRAW_AT = 1.2, REDRAW_REST = 4, REDRAW_STILL = 90, REDRAW_MAX = 50, SNAP_MAX = 100;
  const lineCanvases = (map) => Object.values(map._layers).filter((r) => (r instanceof L.SVG || (r instanceof L.Canvas && r._container && (r._container.width > 1 || r._tfBlank))) && r._bounds && r._container && Object.keys(r._layers).length);
  // What drawing these takes: from the last time each was worked out and drawn (any zoom or move), for the lines it has
  // now, or a guess on the slow side for one never timed (LINE_MS a line; a slow phone takes about 0.03).
  const LINE_MS = 0.05;
  const costOf = (list) => list.reduce((ms, r) => {
    const n = Object.keys(r._layers).length;
    return ms + (r._tfWork != null && r._tfDraw != null && r._tfLines ? (r._tfWork + r._tfDraw) * Math.max(1, n / r._tfLines) : n * LINE_MS);
  }, 0);
  // The quickest of them first, as many as fit in this time (a layer with thousands of lines never holds back the others).
  const fitIn = (list, most) => {
    let ms = 0;
    const take = list.map((r) => [costOf([r]), r]).sort((x, y) => x[0] - y[0]).filter(([c]) => (ms + c <= most ? ((ms += c), true) : false)).map(([, r]) => r);
    return { take, ms };
  };
  // The lines worked out and drawn for where the map is now (nothing while 3D rests them: map3d.js pauses these three).
  function drawLines(r) { r._onZoomEnd(); r._update(); r._updateTransform(r._center, r._zoom); }
  function followZoom(map) {
    let last = 0, timer = 0;
    const off = (r) => { const k = map.getZoomScale(map.getZoom(), r._zoom); return Math.max(k, 1 / k); };
    const draw = (from, most) => {
      if (map._animatingZoom) return;
      const { take: old, ms } = fitIn(lineCanvases(map).filter((r) => off(r) > from), most);
      if (!old.length) return;
      const rest = last + ms * REDRAW_REST - performance.now();
      if (rest > 0) { if (from !== REDRAW_AT) timer = setTimeout(still, rest); return; }
      old.forEach(drawLines);
      last = performance.now();
    };
    // (Behind any finger move already waiting on a busy phone, which starts the wait again.)
    const still = () => { timer = setTimeout(() => draw(1.001, SNAP_MAX), 0); };
    map.on("zoom", (e) => {
      if (map._animatingZoom || !(e.pinch || e.flyTo)) return;   // the slide at the end of a zoom: _animateZoom below
      clearTimeout(timer);
      timer = setTimeout(still, REDRAW_STILL);
      draw(REDRAW_AT, REDRAW_MAX);
    });
    map.on("zoomend", () => clearTimeout(timer));
  }
  L.Map.addInitHook(function () { followZoom(this); });

  // A drawing already made for the end of a zoom, set back to where it showed (at, scale), then let go to its place
  // with the zoom's own slide.
  function slideHome(el, at, scale, home) {
    el.style.transition = "none";
    L.DomUtil.setTransform(el, at, scale);
    void el.offsetWidth;   // starts from there
    el.style.transition = "";
    L.DomUtil.setTransform(el, home, 1);
  }
  const animateZoom = L.Map.prototype._animateZoom;
  L.Map.include({
    _animateZoom(center, zoom, startAnim) {
      const s = startAnim ? this.getZoomScale(zoom) : 0;
      // The end of a pinch (up to half a zoom), not a whole zoom or more by button: those lines would start twice as fat.
      let list = s > 0.65 && s < 1.5 ? fitIn(lineCanvases(this), SNAP_MAX).take : [];
      // Where the end's screen middle shows now, and only the drawings that, shown 1/s as big round it, cover the screen
      // (all of this before the map takes its new place: a turned map's pane slides there with the zoom).
      const was = list.length && this.latLngToLayerPoint(center), size = this.getSize();
      if (list.length) {
        const corners = [[0, 0], [size.x, 0], [0, size.y], [size.x, size.y]].map((c) => this.containerPointToLayerPoint(c));
        list = list.filter((r) => { const h = r._bounds.getSize()._divideBy(2 * s), b = L.bounds(was.subtract(h), was.add(h)); return corners.every((c) => b.contains(c)); });
      }
      animateZoom.apply(this, arguments);
      if (!list.length || !this._animatingZoom) return;
      const mid = this.containerPointToLayerPoint(size.divideBy(2));
      list.forEach((r) => {
        this._animatingZoom = false;   // Leaflet's _update waits for the end of the zoom otherwise
        try { drawLines(r); } finally { this._animatingZoom = true; }
        r._tfFor = viewOf(this);
        const home = r._bounds.min;
        slideHome(r._container, home.subtract(mid)._divideBy(s)._add(was), 1 / s, home);
      });
    },
  });
  // The end of that zoom has nothing left to draw: the lines are already drawn for it. (Not on a canvas made again or
  // shrunk since, by a layer switched off and on or by 3D; one with nothing in view has nothing to draw either.)
  const viewOf = (map) => { const o = map.getPixelOrigin(), s = map.getSize(), p = map._getMapPanePos(); return [map.getZoom(), o.x, o.y, s.x, s.y, p.x, p.y, map.getBearing ? map.getBearing() : 0].join(); };
  const isDrawn = (r) => !!r._tfFor && r._container && !(r instanceof L.Canvas && r._container.width <= 1 && !r._tfBlank) && r._tfFor === viewOf(r._map);
  [L.Canvas, L.SVG].forEach((R) => {
    const { _onZoomEnd: zoomEnd, _update: update, _destroyContainer: gone } = R.prototype;
    R.include({
      _onZoomEnd() {
        if (isDrawn(this)) return;
        const t = performance.now();
        zoomEnd.call(this);
        this._tfWork = performance.now() - t; this._tfLines = Object.keys(this._layers).length;
      },
      _update() {
        if (this._map._animatingZoom && this._bounds) return;   // as Leaflet's own
        const drawn = isDrawn(this);
        this._tfFor = null;
        if (drawn) return;
        const t = performance.now();
        update.call(this);
        this._tfDraw = performance.now() - t;
      },
      _destroyContainer() { gone.call(this); this._tfFor = null; },
    });
  });

  // ---------- two fingers: pinch to zoom, twist to turn ----------
  const angleOf = (map, e) => {
    const a = map.mouseEventToContainerPoint(e.touches[0]), b = map.mouseEventToContainerPoint(e.touches[1]);
    return Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
  };
  L.Map.TouchGestures.include({
    // The middle that keeps the pinched spot (or your dot) under the same screen point at that zoom. It projects at
    // that zoom, as Leaflet's own pinch does: at the old zoom the spot crept off the fingers as the zoom changed.
    _centerAt(zoom) { const map = this._map; return map.unproject(map.project(this._pinchStartLatLng, zoom).subtract(this._delta), zoom); },
    _mid(p1, p2) { return this._anchor ? this._anchor.clone() : p1.add(p2)._divideBy(2); },
    _onTouchStart(e) {
      const map = this._map;
      if (e.touches && e.touches.length > 1) L.DomEvent.preventDefault(e);   // never the browser's own page zoom (see below)
      if (!e.touches || e.touches.length !== 2 || map._animatingZoom || this._zooming || this._rotating) return;
      const p1 = map.mouseEventToContainerPoint(e.touches[0]), p2 = map.mouseEventToContainerPoint(e.touches[1]);
      this._centerPoint = map.getSize()._divideBy(2);
      this._startLatLng = map.containerPointToLatLng(this._centerPoint);
      this._zooming = !!this.zoom;
      if (this._zooming) {
        // Zooming "on the middle" while the map follows you holds the spot where your dot sits instead (map._tfZoomAt):
        // on a phone that's above the bottom sheet, not the map's middle, so a pinch round the middle slid the dot away.
        this._anchor = map.options.touchZoom === "center" && map._tfZoomAt ? map._tfZoomAt() : null;
        if (map.options.touchZoom !== "center" || this._anchor) this._pinchStartLatLng = map.containerPointToLatLng(this._mid(p1, p2));
        this._startDist = this._firstDist = p1.distanceTo(p2);
        this._startZoom = map.getZoom();
      }
      this._rotating = !!this.rotate;
      this._tiltFrom = { mid: p1.add(p2)._divideBy(2), dist: p1.distanceTo(p2), y1: p1.y, y2: p2.y, done: false };
      this._startAngle = angleOf(map, e);
      this._startBearing = map.getBearing();
      this._twist = 0;            // 0 until the fingers have turned TWIST_DEG, then +-TWIST_DEG (taken off so the map doesn't jump)
      this._moved = false;
      map._stop();
      L.DomEvent.on(document, "touchmove", this._onTouchMove, this).on(document, "touchend touchcancel", this._onTouchEnd, this);
      L.DomEvent.preventDefault(e);
    },
    _onTouchMove(e) {
      if (!e.touches || e.touches.length !== 2 || !(this._zooming || this._rotating)) return;
      const map = this._map;
      const p1 = map.mouseEventToContainerPoint(e.touches[0]), p2 = map.mouseEventToContainerPoint(e.touches[1]);
      // Tilt for 3D (map3d.js): both fingers slid up together, before any zoom or turn has started, opens 3D.
      // While both fingers are going up together (and hardly spreading), the map waits instead of zooming: fingers
      // sliding up always spread a little, and that used to start a zoom and pan before the slide was long enough to
      // be a tilt (alex's recording, 2026-11-21: the map zoomed and slid, 3D never opened). Fingers that spread,
      // close or twist first are a pinch or a turn as before; sliding down does nothing here.
      const tf = this._tiltFrom;
      if (tf && !tf.done && !this._moved && !this._twist && window.tfTilt3d && window.tfTilt3d.ok()) {
        const m = p1.add(p2)._divideBy(2), dy = m.y - tf.mid.y, dx = m.x - tf.mid.x;
        const d1 = p1.y - tf.y1, d2 = p2.y - tf.y2, spread = Math.abs(Math.log(p1.distanceTo(p2) / tf.dist));
        const up = d1 < -TILT_STEP && d2 < -TILT_STEP && Math.abs(dx) < -dy * 0.6 && spread < TILT_SPREAD;
        if (up && dy < -TILT_PX) {
          tf.done = true;
          this._onTouchEnd();
          window.tfTilt3d.go();
          L.DomEvent.preventDefault(e);
          return;
        }
        // Still holding while the slide up is larger than the spread (each finger's share of it): a pinch moves the
        // fingers apart far more than up, so it starts zooming as soon as before.
        const hold = up || (dy < -2 && -dy > Math.abs(p1.distanceTo(p2) - tf.dist) / 2 && Math.abs(dx) < 4 - dy * 0.6 &&
          d1 < TILT_STEP && d2 < TILT_STEP && spread < TILT_SPREAD);
        if (hold) { L.DomEvent.preventDefault(e); return; }
      }
      // A pinch that has already zoomed clearly is a zoom: fingers drifting round as they spread don't turn the map then.
      const dist = p1.distanceTo(p2);
      if (this._zooming && !this._twist) { const s = dist / this._firstDist; if (s > PINCH_LOCK || s < 1 / PINCH_LOCK) this._rotating = false; }
      if (this._rotating) {
        const d = norm(angleOf(map, e) - this._startAngle);
        if (!this._twist && Math.abs(d) > TWIST_DEG) { this._twist = d > 0 ? TWIST_DEG : -TWIST_DEG; map.fire("rotatestart", { user: true }); }
        if (this._twist) map.setBearing(this._startBearing + d - this._twist);
      }
      // The map only starts to zoom once the fingers have spread or closed a little (alex, 2026-10-18: "when you zoom
      // and rotate it lag"). A twist alone then never zooms, so letting go doesn't redo every trail line for a new zoom
      // (a second or more on a phone with the whole region's trails), and the map doesn't creep with the fingers.
      // It starts from where the fingers are then, so it doesn't jump.
      // (Zooming on the middle, while the map follows you, waits for the same spread.)
      if (this._zooming && !this._moved) {
        if (Math.abs(Math.log(dist / this._firstDist)) < PINCH_START) { L.DomEvent.preventDefault(e); return; }
        this._startDist = dist;
        if (map.options.touchZoom !== "center" || this._anchor) this._pinchStartLatLng = map.containerPointToLatLng(this._mid(p1, p2));
      }
      if (this._zooming) {
        const scale = dist / this._startDist;
        this._zoom = map.getScaleZoom(scale, this._startZoom);
        if (!map.options.bounceAtZoomLimits && ((this._zoom < map.getMinZoom() && scale < 1) || (this._zoom > map.getMaxZoom() && scale > 1))) this._zoom = map._limitZoom(this._zoom);
        if (map.options.touchZoom === "center" && !this._anchor) this._center = this._startLatLng;
        else {
          this._delta = this._mid(p1, p2)._subtract(this._centerPoint).rotate(-map.getBearing() * L.DomUtil.DEG_TO_RAD);
          this._center = this._centerAt(this._zoom);
        }
        if (!this._moved) { map._moveStart(true, false); this._moved = true; }
        L.Util.cancelAnimFrame(this._animRequest);
        this._animRequest = L.Util.requestAnimFrame(map._move.bind(map, this._center, this._zoom, { pinch: true, round: false }, undefined), this, true);
      }
      L.DomEvent.preventDefault(e);
    },
    _onTouchEnd() {
      const map = this._map, moved = this._moved, zooming = this._zooming;
      L.Util.cancelAnimFrame(this._animRequest);
      L.DomEvent.off(document, "touchmove", this._onTouchMove, this).off(document, "touchend touchcancel", this._onTouchEnd, this);
      if (this._twist) map.fire("rotateend", { user: true });
      this._zooming = this._rotating = this._moved = false; this._twist = 0;
      if (!moved || !zooming) return;
      // Letting go snaps to a whole zoom: the middle is worked out again for it, so the spot stays put through the snap.
      const zoom = map._limitZoom(this._zoom), center = this._delta && (map.options.touchZoom !== "center" || this._anchor) ? this._centerAt(zoom) : this._center;
      if (map.options.zoomAnimation) map._animateZoom(center, zoom, true, map.options.zoomSnap);
      else map._resetView(center, zoom);
    },
  });

  // ---------- mouse: right-drag or Ctrl+drag turns the map ----------
  // A right-click that doesn't drag still reaches the map as a right-click (Skiing uses it to add a point).
  // The 3D map sits inside this one and turns itself: listening here (before it) would turn this map too,
  // and its end would fly the 3D map back to this map's bearing.
  function mouseRotate(map) {
    const box = map.getContainer();
    let down = null, replaying = false, lastTurn = 0, tilted = false;
    const angleAt = (e) => { const r = box.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 180 / Math.PI; };
    const onMove = (e) => {
      if (!down) return;
      if (e.buttons === 0) { onUp(null); return; }   // the button went up where we didn't hear it: stop turning
      if (!down.moved) {
        const dx = e.clientX - down.x, dy = e.clientY - down.y;
        if (Math.abs(dx) + Math.abs(dy) < 5) return;
        // Tilt for 3D: a drag going straight up waits until it's clearly that (then opens 3D, as MapLibre's own
        // right-drag up tilts the 3D map); any other way it turns the map as before.
        if (window.tfTilt3d && window.tfTilt3d.ok() && dy < 0 && Math.abs(dx) < -dy * 0.6) {
          if (-dy < TILT_PX) return;
          lastTurn = Date.now();
          onUp(null);
          // Windows sends the right-click after the button goes up, and the page may only get it seconds later while 3D
          // opens: it opened "New spot" (alex's recording, 2026-11-17). The next right-click before a new press is dropped.
          tilted = true;
          window.tfTilt3d.go();
          e.preventDefault();
          return;
        }
        down.moved = true; box.classList.add("map-turning"); map.fire("rotatestart", { user: true });
      }
      const r = box.getBoundingClientRect();
      if (Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2) < 24) return;   // too near the middle to tell
      map.setBearing(down.bearing + norm(angleAt(e) - down.angle));
      e.preventDefault();
    };
    const onUp = (e) => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      const d = down; down = null;
      if (!d) return;
      if (d.moved) { lastTurn = Date.now(); box.classList.remove("map-turning"); map.fire("rotateend", { user: true }); return; }
      if (d.menu && e) {                                   // the click's own right-click, held back until we knew it wasn't a drag
        replaying = true;
        d.menu.target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: d.menu.x, clientY: d.menu.y, screenX: d.menu.sx, screenY: d.menu.sy, button: 2, ctrlKey: d.menu.ctrl, view: window }));
        replaying = false;
      }
    };
    box.addEventListener("mousedown", (e) => {
      tilted = false;
      if (!(e.button === 2 || (e.button === 0 && e.ctrlKey)) || e.target.closest(".leaflet-control, .leaflet-popup, #map3d") || !map.options.rotate) return;
      if (box.classList.contains("drawing")) return;   // drawing a square to find trails
      if (e.button === 0) { e.stopPropagation(); e.preventDefault(); }   // Ctrl+drag: turn, don't pan
      if (down) onUp(null);                            // the last turn's release was missed
      down = { x: e.clientX, y: e.clientY, angle: angleAt(e), bearing: map.getBearing(), moved: false, menu: null };
      map._stop();
      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
    }, true);
    box.addEventListener("contextmenu", (e) => {
      if (replaying) return;
      if (tilted) { tilted = false; e.preventDefault(); e.stopPropagation(); return; }
      if (down) {                                     // Mac and Linux send it on the press: hold it until the release
        e.preventDefault(); e.stopPropagation();
        down.menu = { target: e.target, x: e.clientX, y: e.clientY, sx: e.screenX, sy: e.screenY, ctrl: e.ctrlKey };
      } else if (Date.now() - lastTurn < 400) { e.preventDefault(); e.stopPropagation(); }   // Windows sends it after a drag
    }, true);
  }

  // ---------- turning back to north (or to any bearing), smoothly ----------
  L.Map.include({
    turnTo(deg, ms = 300) {
      cancelAnimationFrame(this._turnAnim);
      const from = this.getBearing(), d = norm(deg - from);
      if (Math.abs(d) < 0.5 || !ms) { this.setBearing(deg); this.fire("rotateend"); return this; }
      const t0 = performance.now();
      const step = (t) => {
        const k = Math.min(1, (t - t0) / ms), ease = 1 - Math.pow(1 - k, 3);
        this.setBearing(from + d * ease);
        if (k < 1) this._turnAnim = requestAnimationFrame(step); else this.fire("rotateend");
      };
      this._turnAnim = requestAnimationFrame(step);
      return this;
    },
  });

  // ---------- maps drawn by MapLibre on the flat map (leaflet-maplibre-gl: ADV topo, Moto's roads, Fishing's water) ----------
  // Its canvas sits in the turning tile pane. Turned with the rest of the pane, the names MapLibre draws turned too and
  // read upside down past sideways (alex 2026-12-03, screenshot near Daisy Lake). So the canvas is turned back to face
  // the screen, and MapLibre turns the map itself (its own bearing): names stay level and line names read the right
  // way up at any turn, as in 3D. The add-on placed the canvas from the screen's top-left corner and the north-up box;
  // it's placed round the middle of the screen instead.
  const glDeg = (map) => (map && map._rotate ? map._turnDeg || 0 : 0);
  function glPatch() {
    const P = L.MaplibreGL && L.MaplibreGL.prototype;
    if (!P || P._tfTurn) return;
    P._tfTurn = true;
    const topLeft = (g) => g._map.containerPointToLayerPoint(g._map.getSize().divideBy(2)).subtract(g.getSize().divideBy(2))._round();
    // At tl (layer point), turned back by the map's turn round its own middle, so it faces the screen.
    const place = (g) => {
      const tl = (g._tl = topLeft(g)), st = g._container.style, d = glDeg(g._map);
      g._container._leaflet_pos = tl;
      st.transformOrigin = "50% 50%";
      st.transform = `translate3d(${tl.x}px,${tl.y}px,0)` + (d ? ` rotate(${-d}deg)` : "");
    };
    P._tfPlace = function () { place(this); };
    P._initContainer = function () {
      this._container = L.DomUtil.create("div", "leaflet-gl-layer");
      this._resizeContainer();
      place(this);
    };
    // Added again (a style or sport switch) after the map turned: placed for the turn of now.
    const onAdd = P.onAdd;
    P.onAdd = function (map) {
      const r = onAdd.call(this, map);
      if (this._container && this._map) place(this);
      rest(this._glMap);
      return r;
    };
    // While the phone's own map covers the page (html.tf-under, native-map.js), nobody sees this one: it draws nothing,
    // and draws once when the page's map shows again. In the Android Battery Saver test (2026-12-03) its drawing kept the
    // page busy, so the page took up to 4 s to put its flat map back over a native map that drew nothing.
    const root = document.documentElement, under = () => root.classList.contains("tf-under");
    const resting = new Set();
    function rest(gl) {
      if (!gl || gl._tfRest) return;
      gl._tfRest = true;
      const repaint = gl.triggerRepaint, redraw = gl.redraw;
      gl.triggerRepaint = function () { if (under()) { resting.add(this); return; } return repaint.apply(this, arguments); };
      gl.redraw = function () { if (under()) { resting.add(this); return this; } return redraw.apply(this, arguments); };
      gl._tfWake = function () { try { if (this.style) repaint.call(this); } catch {} };
    }
    if (window.MutationObserver) new MutationObserver(() => {
      if (under() || !resting.size) return;
      const all = [...resting];
      resting.clear();
      all.forEach((gl) => gl._tfWake());
    }).observe(root, { attributes: true, attributeFilter: ["class"] });
    P._update = function () {
      if (!this._map) return;
      this._offset = this._map.containerPointToLayerPoint([0, 0]);
      if (this._zooming) return;
      place(this);
      this._transformGL(this._glMap);
    };
    const transformGL = P._transformGL;
    P._transformGL = function (gl) {
      const tr = gl._getTransformForUpdate && gl._getTransformForUpdate();
      if (!tr || !tr.setCenter || !tr.setBearing) return transformGL.call(this, gl);
      const c = this._map.getCenter();
      tr.setCenter(maplibregl.LngLat.convert([c.lng, c.lat]));
      tr.setZoom(this._map.getZoom() - 1);
      tr.setBearing(-glDeg(this._map));
      gl.transform.apply(tr);
      gl._fireMoveEvents();
    };
    // On a map turned (or turned back north) and dragged, a zoom moves the turning pane (map-turn.js _turnC), and the canvas went with it: the
    // map jumped hundreds of pixels away from its trails for as long as a pinch lasted (found 2026-12-22 from alex's
    // "The trails are floating in 2d"). So it is placed again at each step of a pinch, and the slide at the end of a zoom
    // takes off what the pane slides.
    const pinchZoom = P._pinchZoom;
    P._pinchZoom = function () {
      if (this._map._rotate && !this._map._animatingZoom) place(this);
      return pinchZoom.apply(this, arguments);
    };
    const paneSlide = (map) => (map._rotate && map._turnMiddle ? map._turnMiddle().subtract(map._turnC) : L.point(0, 0));
    // The canvas faces the screen, so a zoom's slide and scale are worked out on the screen: the spot zoomed on (e.center)
    // ends up in the middle of the screen.
    P._animateZoom = function (e) {
      const map = this._map, s = map.getZoomScale(e.zoom), mid = map.getSize()._divideBy(2), half = this.getSize()._divideBy(2);
      const tl = mid.subtract(half), spot = map.latLngToContainerPoint(e.center), canvas = this._glMap._actualCanvas, slid = paneSlide(map);
      // Zooming out, the picture of now shrinks to less than the screen: black bars round the map with the trails still
      // drawn over them (alex's recording 2026-12-22). MapLibre draws the end of the zoom right away instead, shown
      // enlarged, and that picture shrinks to the screen's size. (Up to two zooms: more would start as a blur.)
      if (s < 1 && s > 0.2 && !document.documentElement.classList.contains("tf-under")) {
        try {
          this._glMap.jumpTo({ center: e.center, zoom: e.zoom - 1, bearing: -glDeg(map) });
          this._glMap.redraw();
          slideHome(canvas, spot.subtract(tl)._subtract(half.divideBy(s)), 1 / s, L.point(0, 0).subtract(slid));
          return;
        } catch {}   // its style isn't in yet: as before
      }
      const at = tl.subtract(spot)._multiplyBy(s)._add(half)._subtract(slid);
      L.DomUtil.setTransform(canvas, at, s);
    };
    P._transitionEnd = function () {
      L.Util.requestAnimFrame(function () {
        if (!this._map || !this._glMap) return;
        this._resizeContainer();
        place(this);   // a new size turns round a new middle
        L.DomUtil.setTransform(this._glMap._actualCanvas, L.point(0, 0), 1);
        this._glMap.once("moveend", L.Util.bind(this._zoomEnd, this));
        this._glMap.jumpTo({ center: this._map.getCenter(), zoom: this._map.getZoom() - 1, bearing: -glDeg(this._map) });
      }, this);
    };
  }
  function glTrack(map) {
    const gls = new Set();
    const addLayer = map.addLayer;
    map.addLayer = function (layer) {
      glPatch();
      if (L.MaplibreGL && layer instanceof L.MaplibreGL) {
        gls.add(layer);
        // Made before the patch: follows with the layer's _update of the moment (map3d.js rests it, as of this add).
        layer._throttledUpdate = L.Util.throttle(function (e) { this._update(e); }, layer.options.updateInterval, layer);
      }
      return addLayer.apply(this, arguments);
    };
    map.on("layerremove", (e) => gls.delete(e.layer));
    // A turn: MapLibre turns its own map, once per frame at most, and draws it in that same frame, so the map never
    // shows a frame turned back but not yet drawn at the new bearing. During a pinch that also twists (_zooming, when
    // _update waits) the canvas is still turned back and MapLibre's bearing set, or the corners would show empty.
    let turnReq = 0;
    map.on("rotate", () => {
      if (turnReq || !gls.size) return;
      turnReq = L.Util.requestAnimFrame(() => {
        turnReq = 0;
        gls.forEach((g) => {
          if (!g._map || !g._glMap) return;
          if (!g._zooming) g._update();
          else if (!map._animatingZoom) { g._tfPlace(); g._transformGL(g._glMap); }
          try { if (g._glMap.redraw && g._glMap.style) g._glMap.redraw(); } catch {}
        });
      });
    });
  }

  // ---------- compass button ----------
  const Compass = L.Control.extend({
    options: { position: "topleft" },
    onAdd(map) {
      const d = L.DomUtil.create("div", "leaflet-bar rotate-ctl north");
      d.innerHTML = `<a href="#" role="button"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><g class="needle"><path d="M12 2.5 16 12h-8z" fill="#d6202a"/><path d="M12 21.5 8 12h8z" fill="currentColor" opacity=".45"/></g></svg></a>`;
      L.DomEvent.disableClickPropagation(d);
      this._a = d.firstChild; this._needle = d.querySelector(".needle");
      this._a.addEventListener("click", (e) => {
        e.preventDefault();
        if (window.tfRotate.onCompass && window.tfRotate.onCompass()) return;   // Ride mode: north up / facing my way
        map.turnTo(0);
      });
      map.on("rotate", this._sync, this);
      this._map = map; this._container = d;   // (Leaflet sets it only after onAdd: the button had no name until the first turn)
      this._sync();
      return d;
    },
    onRemove(map) { map.off("rotate", this._sync, this); },
    _sync() {
      const b = this._map.getBearing(), north = Math.abs(norm(b)) < 0.5, c = this._container;
      this._needle.setAttribute("transform", `rotate(${b.toFixed(1)} 12 12)`);
      if (!c) return;
      c.classList.toggle("north", north);
      const label = c.dataset.label || (north ? "Map faces north. Turn it with two fingers, or right-drag (Ctrl+drag) with a mouse" : "Turn the map back to north up");
      this._a.title = label; this._a.setAttribute("aria-label", label);
    },
    setMode(label, on) {   // Ride mode sets its own words and lights the button while the map faces your way
      const c = this._container;
      if (label) c.dataset.label = label; else delete c.dataset.label;
      c.classList.toggle("on", !!on);
      this._sync();
    },
  });

  L.Map.addInitHook(function () {
    if (!this.options.rotate) return;
    const map = this;
    // Any other pinch handler still on the map (map-turn.js already swaps out Leaflet's own) would zoom each pinch
    // twice over, two handlers fighting over where the middle of the map is, and redo every trail line twice at the end.
    map._handlers.filter((h) => h !== map.touchGestures && h !== map.touchZoom && h._onTouchStart && h._onTouchEnd && h._onTouchMove).forEach((h) => {
      h.disable();
      map._handlers.splice(map._handlers.indexOf(h), 1);
    });
    // Our own panes turn with the map unless told otherwise.
    // Leaflet's pinch zoom set the class that stops the browser zooming the page on a pinch; with it gone the map
    // allowed page zoom, so a pinch the map didn't take (one starting while the last zoom was still moving) zoomed the
    // whole page out instead: the app shrank into a corner and the map jumped far away, to the Arctic (alex, 2026-10-23,
    // "it does that sometimes when I zoom out").
    if (map.touchZoom && map.touchZoom.enabled()) L.DomUtil.addClass(map._container, "leaflet-touch-zoom");
    // iPhones also zoom the page on their own "gesture" events unless told no.
    ["gesturestart", "gesturechange"].forEach((t) => map._container.addEventListener(t, (e) => e.preventDefault()));
    // A touch that stops the map still gliding after a swipe, or comes right after a pinch, is part of moving the map,
    // not a tap on what's there: its click is dropped, so no spot or pin opens (alex 2026-11-22: "When you navigate on
    // the map often the page pops up"). A drag's own click Leaflet already drops.
    let stopTap = 0, pinchEnd = 0, most = 0;
    map._container.addEventListener("touchstart", (e) => {
      most = Math.max(most, e.touches.length);
      stopTap = e.touches.length === 1 && ((map._panAnim && map._panAnim._inProgress) || map._animatingZoom || Date.now() - pinchEnd < 350) ? Date.now() : 0;
    }, { capture: true, passive: true });
    map._container.addEventListener("touchend", (e) => {
      if (most > 1) pinchEnd = Date.now();
      if (!e.touches.length) most = 0;
    }, { capture: true, passive: true });
    map._container.addEventListener("click", (e) => {
      if (e.target.closest && e.target.closest(".leaflet-control")) return;   // the map's own buttons always work
      if (stopTap && Date.now() - stopTap < 800) { stopTap = 0; e.stopImmediatePropagation(); e.preventDefault(); }
    }, true);
    map.createPane = function (name, container) { return createPane.call(this, name, container || this._rotatePane); };
    mouseRotate(map);
    glTrack(map);
    map.compass = new Compass().addTo(map);
  });

  const css = document.createElement("style");
  css.textContent = `
/* (as strong as the map buttons' own rule, which made the link a plain block: the needle sat at the top of its button) */
.leaflet-container .leaflet-bar.rotate-ctl a { display: grid; place-items: center; }
.leaflet-bar.rotate-ctl.on a, .leaflet-bar.rotate-ctl.on a:hover, .leaflet-bar.rotate-ctl.on a:focus { background: #2b7de9; color: #fff; }
.leaflet-container.map-turning { cursor: grabbing; }
@media (max-width: 760px) { .app:not(.riding) .rotate-ctl.north { display: none; } }
/* One compass on a map, in every sport (alex's recording 2026-12-29: two on MTB's 3D map). Over the phone app's own 3D map
   that map's own shows (this one turns only the flat map, hidden there). On the website's 3D map the one in its zoom box, which
   follows every turn and levels a tilt too; while recording, this one, which switches north up / facing my way. */
html.tf-under .rotate-ctl, .app:not(.riding) #map.is3d:has(.maplibregl-ctrl-compass) .rotate-ctl, .app.riding #map .maplibregl-ctrl-compass { display: none; }
`;
  document.head.appendChild(css);
})();
