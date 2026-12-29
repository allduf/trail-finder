// Turning the flat map: our own code on top of Leaflet (alex, 2026-11-30: replaces the GPL library used before, with
// the same behaviour for users). rotate.js adds the gestures, the compass and the rest on top of this file.
// A map made with { rotate: true } gets:
// - map.setBearing(deg) and map.getBearing() (degrees, -180..180; positive turns the map clockwise), and a "rotate"
//   event on each change;
// - two panes inside the map pane: one that turns (tiles, trail lines and our own panes) and one that doesn't
//   (pins, labels, popups), so names stay level and pins stay upright;
// - map.touchGestures (two fingers: pinch and twist; rotate.js fills in how), with map.touchZoom and map.touchRotate
//   as its on/off switches.
//
// How it works: Leaflet places everything at "layer points" (pixels from the map's top-left at the last reset). The
// turning pane shows layer point L on screen at M + R*L + c, where M is the map pane's own offset (moved by a drag),
// R the turn, and c an offset chosen so that the middle of the screen stays put when the map turns or zooms. Pins in
// the pane that doesn't turn are placed straight at R*L + c. The point conversions below use the same formula, so a
// tap, the map's middle and its bounds stay right at any angle. With { rotate: false } (or no option) nothing changes.
(() => {
  "use strict";
  if (!window.L || !L.Map || L.Map.prototype.setBearing) return;
  const Map = L.Map.prototype;
  const DEG = Math.PI / 180;
  L.DomUtil.DEG_TO_RAD = DEG;
  L.Map.mergeOptions({ rotate: false, bearing: 0, touchRotate: false });

  // A point turned by theta (radians), the same way the map turns on screen.
  L.Point.prototype.rotate = function (theta) {
    const c = Math.cos(theta), s = Math.sin(theta);
    return new L.Point(this.x * c - this.y * s, this.x * s + this.y * c);
  };

  const norm = (d) => { d = ((d % 360) + 360) % 360; return d > 180 ? d - 360 : d; };   // -180..180
  // Width and height of the box a w x h screen covers when it's turned.
  const spread = (map, w, h) => {
    const c = Math.abs(map._turnCos), s = Math.abs(map._turnSin);
    return new L.Point(c * w + s * h, s * w + c * h);
  };
  const turn = (map, p) => new L.Point(p.x * map._turnCos - p.y * map._turnSin, p.x * map._turnSin + p.y * map._turnCos);
  const unturn = (map, p) => new L.Point(p.x * map._turnCos + p.y * map._turnSin, -p.x * map._turnSin + p.y * map._turnCos);
  // Layer point -> where it sits in the pane that doesn't turn, and back.
  const toFlat = (map, p) => turn(map, p)._add(map._turnC);
  const fromFlat = (map, p) => unturn(map, p.subtract(map._turnC));
  // The offset that keeps the screen's middle on the same layer point at any angle (after Leaflet set a new origin,
  // the middle of the screen is at layer point size/2 - M).
  const middleC = (map) => {
    const h = map.getSize()._divideBy(2)._subtract(map._getMapPanePos());
    return h.subtract(turn(map, h));
  };
  const paint = (map) => {
    const c = map._turnC, st = map._rotatePane.style;
    st.transform = `translate3d(${c.x}px,${c.y}px,0) rotate(${map._turnDeg}deg)`;
  };
  const setAngle = (map, deg) => {
    map._turnDeg = deg;
    map._turnCos = Math.cos(deg * DEG);
    map._turnSin = Math.sin(deg * DEG);
  };

  // ---------- panes ----------
  const initPanes = Map._initPanes;
  Map._initPanes = function () {
    if (!this.options.rotate) return initPanes.call(this);
    this._panes = {};
    this._paneRenderers = {};
    this._mapPane = this.createPane("mapPane", this._container);
    L.DomUtil.setPosition(this._mapPane, new L.Point(0, 0));
    this._rotatePane = this.createPane("rotatePane", this._mapPane);
    this._norotatePane = this.createPane("norotatePane", this._mapPane);
    // A zoom's animation slides this pane's offset with the tiles and pins (Leaflet's own zoom transition).
    L.DomUtil.addClass(this._rotatePane, "leaflet-zoom-animated");
    this._rotatePane.style.transformOrigin = "0 0";
    this.createPane("tilePane", this._rotatePane);
    this.createPane("overlayPane", this._rotatePane);
    ["shadowPane", "markerPane", "tooltipPane", "popupPane"].forEach((n) => this.createPane(n, this._norotatePane));
    if (!this.options.markerZoomAnimation) {
      L.DomUtil.addClass(this._panes.markerPane, "leaflet-zoom-hide");
      L.DomUtil.addClass(this._panes.shadowPane, "leaflet-zoom-hide");
    }
    this._rotate = true;
    this._norot = false;
    this._turnC = new L.Point(0, 0);
    setAngle(this, norm(+this.options.bearing || 0));
    paint(this);
  };

  // ---------- turning ----------
  Map.getBearing = function () { return !this._rotate ? 0 : this._turnNext != null ? this._turnNext : this._turnDeg; };
  Map.setBearing = function (deg) {
    if (!this._rotate) return this;
    deg = norm(+deg || 0);
    // During a zoom's short animation the turning pane slides with the tiles: a turn then waits for its end (a quarter
    // of a second), or the tiles and lines would lag behind the pins.
    if (this._animatingZoom) { this._turnNext = deg; return this; }
    this._turnNext = null;
    if (deg === this._turnDeg) return this;
    const was = this._norot;
    this._norot = false;
    const ready = this._loaded && this._pixelOrigin;
    // The layer point in the middle of the screen stays there.
    const mid = ready ? this.containerPointToLayerPoint(this.getSize()._divideBy(2)) : null;
    setAngle(this, deg);
    if (ready) this._turnC = this.getSize()._divideBy(2)._subtract(this._getMapPanePos())._subtract(turn(this, mid));
    this._norot = was;
    paint(this);
    return this.fire("rotate");
  };

  // Leaflet's _move, plus the turning pane's offset for the new origin.
  Map._move = function (center, zoom, data, supressEvent) {
    if (zoom === undefined) zoom = this._zoom;
    const zoomChanged = this._zoom !== zoom;
    this._zoom = zoom;
    this._lastCenter = center;
    this._pixelOrigin = this._getNewPixelOrigin(center);
    if (this._rotate) { this._turnC = middleC(this); paint(this); }
    if (!supressEvent) {
      if (zoomChanged || (data && data.pinch)) this.fire("zoom", data);
      this.fire("move", data);
    } else if (data && data.pinch) this.fire("zoom", data);
    return this;
  };

  // The turning pane's offset once the map takes a new origin here (rotate.js: where a zoom's slide takes it).
  Map._turnMiddle = function () { return middleC(this); };

  const zoomEnd = Map._onZoomTransitionEnd;
  Map._onZoomTransitionEnd = function () {
    zoomEnd.call(this);
    if (this._turnNext != null && !this._animatingZoom) this.setBearing(this._turnNext);
  };

  // ---------- point conversions ----------
  // Pins, labels and popups sit in the pane that doesn't turn: while one of them places itself, map._norot is on and
  // "layer points" mean places in that pane.
  const o = {
    toLayer: Map.latLngToLayerPoint, fromLayer: Map.layerPointToLatLng,
    toContainer: Map.layerPointToContainerPoint, fromContainer: Map.containerPointToLayerPoint,
    toNewLayer: Map._latLngToNewLayerPoint, getPixelBounds: Map.getPixelBounds,
    centerOffset: Map._getCenterOffset, boundsZoom: Map.getBoundsZoom,
  };
  Map.latLngToLayerPoint = function (ll) {
    const p = o.toLayer.call(this, ll);
    return this._rotate && this._norot ? toFlat(this, p) : p;
  };
  Map.layerPointToLatLng = function (p) {
    return o.fromLayer.call(this, this._rotate && this._norot ? fromFlat(this, L.point(p)) : p);
  };
  Map.layerPointToContainerPoint = function (p) {
    p = L.point(p);
    return o.toContainer.call(this, this._rotate && !this._norot ? toFlat(this, p) : p);
  };
  Map.containerPointToLayerPoint = function (p) {
    const q = o.fromContainer.call(this, p);
    return this._rotate && !this._norot ? fromFlat(this, q) : q;
  };
  // Where a pin goes once a zoom (being animated) is done: the offset then is the one that keeps the middle in place.
  Map._latLngToNewLayerPoint = function (ll, zoom, center) {
    const p = o.toNewLayer.call(this, ll, zoom, center);
    return this._rotate && this._norot ? turn(this, p)._add(middleC(this)) : p;
  };
  // The view's box covers the whole turned screen.
  Map.getPixelBounds = function (center, zoom) {
    if (!this._rotate) return o.getPixelBounds.call(this, center, zoom);
    const z = zoom === undefined ? this._zoom : zoom;
    const mid = this.project(center || this.getCenter(), z), s = this.getSize(), half = spread(this, s.x, s.y)._divideBy(2);
    return new L.Bounds(mid.subtract(half), mid.add(half));
  };
  // How far a spot is from the middle, in screen pixels (for panBy).
  Map._getCenterOffset = function (ll) {
    if (!this._rotate) return o.centerOffset.call(this, ll);
    return this.latLngToContainerPoint(ll).subtract(this.getSize()._divideBy(2));
  };
  // Fitting a box on a turned map: fit the box its turned outline needs.
  Map.getBoundsZoom = function (bounds, inside, padding) {
    if (!this._rotate || inside || !this._turnSin) return o.boundsZoom.apply(this, arguments);
    bounds = L.latLngBounds(bounds);
    const z = this.getZoom() || 0, nw = this.project(bounds.getNorthWest(), z), se = this.project(bounds.getSouthEast(), z);
    const size = se.subtract(nw), half = spread(this, size.x, size.y)._divideBy(2), mid = nw.add(se)._divideBy(2);
    const wide = L.latLngBounds(this.unproject(mid.subtract(half), z), this.unproject(mid.add(half), z));
    return o.boundsZoom.call(this, wide, inside, padding);
  };

  // Runs fn with "layer points" meaning places in the pane that doesn't turn, when el is in that pane.
  const flatFor = (map, el, fn) => {
    if (!map || !map._rotate) return fn();
    const was = map._norot;
    map._norot = !el || !map._rotatePane.contains(el);
    try { return fn(); } finally { map._norot = was; }
  };
  const flat = (proto, name, elOf) => {
    const fn = proto[name];
    if (!fn) return;
    proto[name] = function () { return flatFor(this._map, elOf(this), () => fn.apply(this, arguments)); };
  };

  // ---------- pins ----------
  const iconPane = (m) => m._icon && m._icon.parentNode;
  flat(L.Marker.prototype, "update", iconPane);
  flat(L.Marker.prototype, "_animateZoom", iconPane);
  const markerEvents = L.Marker.prototype.getEvents;
  L.Marker.prototype.getEvents = function () {
    const ev = markerEvents.call(this);
    if (this._map && this._map._rotate) ev.rotate = this.update;
    return ev;
  };
  // Pins made with { rotateWithView: true } (Ride mode's arrow, one-way arrows) turn with the map, round their anchor.
  const setPos = L.Marker.prototype._setPos;
  L.Marker.prototype._setPos = function (pos) {
    setPos.call(this, pos);
    const map = this._map, icon = this._icon;
    if (!icon || !map || !map._rotate || !this.options.rotateWithView) return;
    icon.style.transformOrigin = `${-parseFloat(icon.style.marginLeft) || 0}px ${-parseFloat(icon.style.marginTop) || 0}px`;
    icon.style.transform += ` rotate(${map._turnDeg}deg)`;
  };
  // Dragging a pin (moto.js): it moves in the pane that doesn't turn.
  const initInteraction = L.Marker.prototype._initInteraction;
  L.Marker.prototype._initInteraction = function () {
    initInteraction.call(this);
    const d = this.dragging, P = d && Object.getPrototypeOf(d);
    if (!P || P._tfTurn || !P._onDrag) return;
    P._tfTurn = true;
    const onDrag = P._onDrag;
    P._onDrag = function (e) { const m = this._marker; return flatFor(m._map, iconPane(m), () => onDrag.call(this, e)); };
  };

  // ---------- popups and labels ----------
  const boxPane = (d) => d._container && d._container.parentNode;
  [L.Popup.prototype, L.Tooltip.prototype].forEach((P) => {
    ["_updatePosition", "_animateZoom", "_adjustPan", "_setPosition"].forEach((n) => {
      flat(P, n, boxPane);
    });
  });
  const overlayEvents = L.DivOverlay.prototype.getEvents;
  L.DivOverlay.prototype.getEvents = function () {
    const ev = overlayEvents.call(this);
    if (this._map && this._map._rotate) ev.rotate = this._updatePosition;
    return ev;
  };

  // ---------- tiles: fetch the ones a turned screen shows ----------
  const tiledBounds = L.GridLayer.prototype._getTiledPixelBounds;
  L.GridLayer.prototype._getTiledPixelBounds = function (center) {
    const map = this._map;
    if (!map._rotate || !map._turnSin) return tiledBounds.call(this, center);
    const zoom = map._animatingZoom ? Math.max(map._animateToZoom, map.getZoom()) : map.getZoom();
    const scale = map.getZoomScale(zoom, this._tileZoom), mid = map.project(center, this._tileZoom).floor();
    const s = map.getSize(), half = spread(map, s.x, s.y)._divideBy(scale * 2);
    return new L.Bounds(mid.subtract(half), mid.add(half));
  };
  const gridEvents = L.GridLayer.prototype.getEvents;
  L.GridLayer.prototype.getEvents = function () {
    const ev = gridEvents.call(this);
    if (this._map && this._map._rotate) ev.rotate = this._tfTurn || (this._tfTurn = L.Util.throttle(this._onMoveEnd, 150, this));
    return ev;
  };

  // ---------- trail lines (canvas and SVG): their box covers the turned screen ----------
  const R = L.Renderer.prototype, rendererUpdate = R._update, rendererTransform = R._updateTransform, rendererEvents = R.getEvents;
  R._update = function () {
    const map = this._map;
    if (!map._rotate) return rendererUpdate.call(this);
    const p = this.options.padding, s = map.getSize(), box = spread(map, s.x, s.y);
    const mid = map.containerPointToLayerPoint(s.divideBy(2));
    const min = mid.subtract(box.multiplyBy(0.5 + p)).round();
    this._bounds = new L.Bounds(min, min.add(box.multiplyBy(1 + p * 2)).round());
    this._center = map.getCenter();
    this._zoom = map.getZoom();
  };
  // During a zoom: Leaflet's, with the box's own size (it's no longer the screen's size).
  R._updateTransform = function (center, zoom) {
    const map = this._map;
    if (!map._rotate || !this._bounds) return rendererTransform.call(this, center, zoom);
    const scale = map.getZoomScale(zoom, this._zoom), half = this._bounds.getSize()._divideBy(2);
    const at = half.multiplyBy(-scale).add(map.project(this._center, zoom)).subtract(map._getNewPixelOrigin(center, zoom));
    if (L.Browser.any3d) L.DomUtil.setTransform(this._container, at, scale);
    else L.DomUtil.setPosition(this._container, at);
  };
  // rotate.js decides when a turn needs the lines redrawn (only once a corner of the screen would go past them).
  R.getEvents = function () {
    const ev = rendererEvents.call(this);
    if (this._map && this._map._rotate) ev.rotate = this._update;
    return ev;
  };

  // ---------- two fingers ----------
  // One handler for pinch and twist (rotate.js fills in _onTouchStart, _onTouchMove and _onTouchEnd); its zoom and
  // rotate switches are map.touchZoom and map.touchRotate, so code that turns pinch zoom on or off works as before.
  L.Map.TouchGestures = L.Handler.extend({
    zoom: false,
    rotate: false,
    addHooks() { L.DomEvent.on(this._map._container, "touchstart", this._onTouchStart, this); },
    removeHooks() {
      L.DomEvent.off(this._map._container, "touchstart", this._onTouchStart, this);
      if (this._zooming || this._rotating) this._onTouchEnd();   // switched off mid-pinch: let go of it
    },
    _onTouchStart() {},
    _onTouchMove() {},
    _onTouchEnd() {},
    _sync() { if (this.zoom || this.rotate) this.enable(); else this.disable(); },
  });
  const Switch = (key) => L.Handler.extend({
    addHooks() {
      const g = this._map.touchGestures;
      g[key] = true; g._sync();
      if (key === "zoom") L.DomUtil.addClass(this._map._container, "leaflet-touch-zoom");
    },
    removeHooks() {
      const g = this._map.touchGestures;
      g[key] = false; g._sync();
      if (key === "zoom") L.DomUtil.removeClass(this._map._container, "leaflet-touch-zoom");
    },
  });
  L.Map.TouchZoomSwitch = Switch("zoom");
  L.Map.TouchRotateSwitch = Switch("rotate");
  L.Map.addInitHook(function () {
    if (!this._rotate || !L.Map.TouchGestures.prototype._centerAt) return;   // rotate.js missing: Leaflet's pinch stays
    const old = this.touchZoom;
    if (old) {
      old.disable();
      const i = this._handlers.indexOf(old);
      if (i >= 0) this._handlers.splice(i, 1);
    }
    this.addHandler("touchGestures", L.Map.TouchGestures);
    this.addHandler("touchZoom", L.Map.TouchZoomSwitch);
    this.addHandler("touchRotate", L.Map.TouchRotateSwitch);
  });
})();
