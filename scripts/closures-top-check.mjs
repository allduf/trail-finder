// A closure's colour is never covered by another area's (alex 2026-12-16, Skiing's Snowmobile view in 3D at Mount Brew:
// "where is there blue there? it is not a glacier", "and if it right the red lag over it": the Brew community watershed's
// cyan was drawn over the red Mount Brew closure; project rule 13, closed means closed).
// The website's 3D map and native 3D draw the flat map's filled areas in the order they were made (Leaflet's number,
// L.stamp, lowest first), and the flat map draws one canvas's areas in the order they were added. area-order.js puts a
// closure (option closure: true) back over any area that comes onto the map over it.
// This reads the map after each phone and computer step (as the "twice on screen" and pins checks) and lists every
// closure that another filled area on the map overlaps (by their boxes) and would be drawn over: made after it (the 3D
// maps), or after it in the same canvas (the flat map).

// Runs in the page: returns a list of problems (plain sentences, at most a few).
export function closureCoverProblems() {
  const L = window.L, map = window.tfLeaflet;
  if (!L || !map) return [];
  const hidden = new Map();
  const paneOff = (l) => {
    const o = l.options, name = (o.renderer && o.renderer.options.pane) || o.pane || "overlayPane";
    if (!hidden.has(name)) { const el = map.getPane(name); hidden.set(name, !!el && getComputedStyle(el).display === "none"); }
    return hidden.get(name);
  };
  const closures = [], others = [];
  map.eachLayer((l) => {
    if (!(l instanceof L.Polygon) || l.options.fill === false || !(+l.options.fillOpacity > 0) || paneOff(l)) return;
    (l.options.closure ? closures : others).push(l);
  });
  if (!closures.length || !others.length) return [];
  // Each canvas's drawing order (Leaflet's canvas renderer keeps a list, first drawn first).
  const canvasAt = new Map();
  const canvasOrder = (r) => {
    if (!r || !r._drawFirst) return null;
    if (!canvasAt.has(r)) { const m = new Map(); let i = 0; for (let o = r._drawFirst; o; o = o.next) m.set(o.layer, i++); canvasAt.set(r, m); }
    return canvasAt.get(r);
  };
  const nameOf = (l) => {
    const t = l.getTooltip && l.getTooltip();
    if (!t) return "an area";
    const d = document.createElement("div"); d.innerHTML = String(t.getContent()); return (d.textContent.trim().split(":")[0] || "an area").slice(0, 60);
  };
  const out = [];
  for (const c of closures) {
    const k = L.stamp(c), b = c.getBounds(), co = canvasOrder(c._renderer);
    if (!b.isValid()) continue;
    for (const a of others) {
      const ab = a.getBounds();
      if (!ab.isValid() || !ab.intersects(b)) continue;
      const in3d = L.stamp(a) > k;
      const ao = co && a._renderer === c._renderer ? co : null;
      const flat = !!ao && ao.get(a) > ao.get(c);
      if (in3d || flat) { out.push(`${nameOf(a)} is drawn over the closure ${nameOf(c)} (${[in3d ? "3D maps" : "", flat ? "flat map" : ""].filter(Boolean).join(" and ")})`); break; }
    }
    if (out.length >= 3) break;
  }
  return out;
}
