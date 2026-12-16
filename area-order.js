// Closures are never covered by another area's colour (alex 2026-12-16, Skiing's Snowmobile view in 3D at Mount Brew:
// "where is there blue there? it is not a glacier", "and if it right the red lag over it": the Brew community
// watershed's see-through cyan was drawn over the red Mount Brew closure, which only showed as teal; project rule 13,
// closed means closed).
// The flat map stacks its areas by pane, but the website's 3D map (map3d.js) and native 3D (native-map.js) draw every
// filled area in the order the flat map made it (its Leaflet number: L.stamp), with no panes. An area made after a
// closure (a watershed or park coming into view on a move, a layer whose file came in later, glaciers turned on after
// the uphill closures) was drawn over it there.
// A closure area says so with the option `closure: true` (sled-zones.js, uphill.js, rogers.js, hunting.js, fishing.js,
// moto.js and index.html's motor vehicle and fire closures). Whenever another filled area comes onto the map over one,
// the closure is taken off and put back at once (in its own layer group), so it gets a newer number than the area and
// draws over it: on the flat map (last in its canvas), on the website's 3D map and in native 3D, on every app build
// (nothing new needed on the phones). Closures keep their order among themselves.
// The phone test checks it after every step, in every sport (scripts/closures-top-check.mjs).
(() => {
  "use strict";
  const map = window.tfLeaflet, L = window.L;
  if (!map || !L || window.tfAreaOrder) return;
  const filled = (l) => l instanceof L.Polygon && l.options.fill !== false && +l.options.fillOpacity > 0;
  const closures = new Set();   // closure areas on the map now
  let fresh = [], soon = false;
  map.on("layeradd", (e) => {
    const l = e.layer;
    if (!filled(l)) return;
    if (l.options.closure) { closures.add(l); return; }
    if (!closures.size) return;
    fresh.push(l);
    // Once the code adding areas is done (a whole draw adds many): one pass, before the next frame is painted.
    if (!soon) { soon = true; Promise.resolve().then(lift); }
  });
  map.on("layerremove", (e) => { if (e.layer.options && e.layer.options.closure) closures.delete(e.layer); });

  // The layer group each layer is in (a closure put back must go back in its own group, so the group can still take it off).
  function groupsOf() {
    const g = new Map();
    map.eachLayer((x) => { if (x instanceof L.LayerGroup) x.eachLayer((y) => { if (!g.has(y)) g.set(y, x); }); });
    return g;
  }
  function lift() {
    soon = false;
    const news = fresh.filter((l) => map.hasLayer(l));
    fresh = [];
    if (!news.length || !closures.size) return;
    const nb = news.map((l) => [L.stamp(l), l.getBounds()]);
    const under = [...closures].filter((c) => {
      if (!map.hasLayer(c)) return false;
      const k = L.stamp(c), b = c.getBounds();
      return nb.some(([n, bb]) => n > k && bb.intersects(b));
    }).sort((a, b) => L.stamp(a) - L.stamp(b));
    if (!under.length) return;
    const groups = groupsOf();
    for (const c of under) {
      const g = groups.get(c) || map;
      g.removeLayer(c);
      delete c._leaflet_id;   // a new number, after the areas it must cover
      g.addLayer(c);
    }
  }
  // For the phone test: lay them out now.
  window.tfAreaOrder = { lift: () => { if (soon) lift(); } };
})();
