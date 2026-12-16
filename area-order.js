// Closures are never covered by another area's colour (alex 2026-12-16, Skiing's Snowmobile view in 3D at Mount Brew:
// "where is there blue there? it is not a glacier", "and if it right the red lag over it": the Brew community
// watershed's see-through cyan was drawn over the red Mount Brew closure; project rule 13, closed means closed).
// The flat map stacks its areas by pane, but the website's 3D map (map3d.js) and native 3D (native-map.js) draw every
// filled area in the order the flat map made it (its Leaflet number: L.stamp), with no panes. An area made after a
// closure (a watershed or park coming into view on a move, a layer whose file came in later, glaciers turned on after
// the uphill closures, a sport's closures put back on the map after other areas were made) was drawn over it there.
// A closure says so with the option `closure: true` (sled-zones.js, uphill.js with its crosshatch, rogers.js, hunting.js,
// fishing.js, moto.js and index.html's motor vehicle and fire closures). After areas or closures come onto the map, every closure
// that a filled area made after it overlaps is taken off and put back at once (in its own layer group), so it gets a
// newer number and draws over the area: on the flat map (last in its canvas), on the website's 3D map and in native 3D,
// on every app build (nothing new needed on the phones). The closures over a moved one that overlap it (Rogers Pass's
// small special closures inside a bigger area, a crosshatch over its area) move with it, so closures keep their order
// among themselves. Only a closure whose order has to change is moved (native 3D is sent it again).
// The phone test checks it after every step, in every sport (scripts/closures-top-check.mjs).
// A moved closure gets a number above every area's (from BIG up, in the order closures are moved), so the 3D maps draw it
// over every area made later too, and it never has to be taken off the map again: an area added after it to its own canvas
// (a park or watershed with the snowmobile closures) only brings it to the front of that canvas on the flat map. Closures
// keep the order they came onto the map in among themselves. Moving every overlapping closure each time a glacier,
// watershed or park came into view (most pans in Skiing: 148 moves in 10 pans at Whistler) sent those closures to native
// 3D again on every pan (alex 2026-12-16 on build 369: "the winter map lag more than before").
(() => {
  "use strict";
  const map = window.tfLeaflet, L = window.L;
  if (!map || !L || window.tfAreaOrder) return;
  const filled = (l) => l instanceof L.Polygon && l.options.fill !== false && +l.options.fillOpacity > 0;
  const closures = new Set(), areas = new Set();   // on the map now: closures (any shape), other filled areas
  const BIG = 1e8;   // far above any number Leaflet gives (and within the apps' whole-number keys)
  let soon = false, moving = false, top = BIG, seq = 0;
  const at = new WeakMap();   // layer -> when it came onto the map (or was last moved)
  const born = new WeakMap();   // closure -> when it came onto the map: the order closures keep among themselves
  const later = () => { if (!soon) { soon = true; Promise.resolve().then(lift); } };   // once the code adding them is done
  map.on("layeradd", (e) => {
    const l = e.layer;
    if (moving || !(l instanceof L.Path)) return;
    if (l.options.closure) { closures.add(l); at.set(l, ++seq); born.set(l, seq); if (areas.size) later(); }
    else if (filled(l)) { areas.add(l); at.set(l, ++seq); if (closures.size) later(); }
  });
  map.on("layerremove", (e) => { if (!moving) { closures.delete(e.layer); areas.delete(e.layer); } });

  function lift() {
    soon = false;
    if (!closures.size || !areas.size) return;
    // In the order they came onto the map (as they were drawn before any moved), each one compared with those before it.
    const cl = [...closures].sort((a, b) => (born.get(a) || 0) - (born.get(b) || 0) || L.stamp(a) - L.stamp(b));
    const ab = [...areas].map((a) => [L.stamp(a), a.getBounds(), at.get(a) || 0, a._renderer]).filter((x) => x[1].isValid());   // (a shape with no points covers nothing)
    const move = [], seen = [];   // seen: [bounds, its number once this pass is done, brought to the front now]
    let next = top;
    for (const c of cl) {
      const k = L.stamp(c), b = c.getBounds(), t = at.get(c) || 0;
      if (!b.isValid()) continue;
      const near = seen.filter((x) => x[0].intersects(b));
      // A new number (renum, 3D maps and flat map): under an area made after it (only until it has a number from BIG up),
      // or under a closure that came before it and overlaps it (one renumbered in this pass included): closures keep
      // their order among themselves. Otherwise brought to the front of its own canvas only (flat map): an area added to
      // that canvas after it, or a closure before it brought to the front now.
      const renum = (k < BIG && ab.some(([n, bb]) => n > k && bb.intersects(b))) || near.some((x) => x[1] > k);
      const front = !renum && (ab.some(([, bb, ta, r]) => ta > t && r === c._renderer && bb.intersects(b)) || near.some((x) => x[2]));
      seen.push([b, renum ? ++next : k, front]);
      if (renum || front) move.push([c, b, renum]);
    }
    if (!move.length) return;
    const groups = [];
    map.eachLayer((x) => { if (x instanceof L.LayerGroup) groups.push(x); });
    moving = true;
    try {
      for (const [c, , renum] of move) {
        at.set(c, ++seq);
        // Only its canvas's order on the flat map: nothing new for the 3D maps.
        if (!renum) { c.bringToFront(); continue; }
        const g = groups.find((x) => x.hasLayer(c)) || map;
        g.removeLayer(c);
        c._leaflet_id = ++top;   // a new number, after the areas it must cover now and later
        g.addLayer(c);
      }
    } finally { moving = false; }
  }
  window.tfAreaOrder = { lift };   // (loaded once)
})();
