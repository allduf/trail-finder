// Pins close together (alex 2026-12-13, iPhone native 3D in Skiing at the Brandywine staging area: "I can't click on it
// and hard to see it from far. When only two icons at almost same location put it side by side if their is more you can
// separate them when we zoom closer. Make sure it is the same in all sports"). The snowmobile club's pin was 18 px, sat
// on the trail next to the parking webcam, and a tap on it opened the club's card inside the sheet left down at the
// bottom of the screen, so nothing seemed to happen.
// Run by phone-test.mjs (pinSpreadCheck) on the flat map at iPhone size, with stand-in pins of both kinds (a tfPinDot
// canvas pin and an html tfPin marker, as every sport and region uses):
//  1. two pins 3 px apart are shown side by side, level, not touching; their spots on the ground don't move, and the
//     spot native 3D is sent (tfPinSpread.spot) is where they're shown;
//  2. four pins on one spot are one pin with "4" (the four hidden, and left out of native 3D); a tap on it opens them in
//     a ring, none touching; three pins 2 px apart are one pin with "3", and a tap on it zooms in until they come apart;
//  3. no canvas pin is under 28 px (the club's was 18; 24 until alex 2026-12-13 "Icon is not visible enough"), and the
//     canvas pin's tap area is at least 40 px;
//  3b. every pin has a dark ring round its white edge, html (box-shadow) and canvas (tfPinCanvas, which native 3D's
//     Moto/Fishing pictures use too), so it reads on snow and on dark forest (alex 2026-12-13, native 3D Satellite);
//  3c. under native 3D two pins side by side get more room (the native map shows them up to 1.4x closer and hid one:
//     alex's recording 2026-12-13, the club's pin went as he zoomed in at Brandywine);
//  3d. a count pin with a red closure pin in it wears the closure's red sign, and one without has none (2026-12-26, alex "Yes, add the red mark": Shannon Falls Park's
//     closure was a plain "3" at Squamish in every sport). Native 3D's picture of it: phone-test.mjs nativeChipCheck;
//  4. the real Brandywine club pin (Skiing, Snowmobile view): a tap brings the sheet up with the club's card in view.

// In the page: stand-in pins around the map's centre; returns what the pins look like after pin-spread.js ran.
export async function pinSpreadProbe() {
  const L = window.L, map = window.tfLeaflet, PS = window.tfPinSpread;
  if (!PS || !window.tfPinDot) return { err: "pin-spread.js or tfPinDot missing" };
  const c = map.getSize().divideBy(2), at = (dx, dy) => map.containerPointToLatLng(c.add([dx, dy]));
  const lay = L.layerGroup().addTo(map), mk = [];
  const dot = (ll, title) => { const m = window.tfPinDot(ll, { icon: "sled", c: "#c2255c", side: 18, title }); m.on("click", () => {}); lay.addLayer(m); mk.push(m); return m; };
  const html = (ll, title) => { const m = L.marker(ll, { icon: L.divIcon({ className: "", html: window.tfPin("camera", { cls: "wc-pin bc" }), iconSize: [30, 30], iconAnchor: [15, 15] }), title }); m.on("click", () => {}); lay.addLayer(m); mk.push(m); return m; };
  const A = dot(at(-100, -150), "Pair A"), B = html(at(-97, -150), "Pair B"), lone = dot(at(0, 260), "Lone");
  const sameAt = at(-90, 140), four = [dot(sameAt, "S1"), html(sameAt, "S2"), dot(sameAt, "S3"), html(sameAt, "S4")];
  const three = [dot(at(90, 20), "Z1"), html(at(92, 21), "Z2"), dot(at(89, 19), "Z3")];
  // Two open pins in a group of three (a saved tour's lifts, 2026-12-13: "7th Heaven" and "Glacier Express" stacked)
  const openDot = (ll, title) => { const m = window.tfPinDot(ll, { icon: "sled", c: "#c2255c", side: 18, title, on: true }); m.on("click", () => {}); lay.addLayer(m); mk.push(m); return m; };
  const opens = [openDot(at(100, -260), "O1"), openDot(at(102, -259), "O2")];
  dot(at(101, -261), "O3");
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  PS.run(); await wait(120); PS.run();
  const cp = (l) => map.latLngToContainerPoint(PS.spot(l));
  // A planned route's numbers (alex's recording 2026-12-29: point 6 behind 4 and 5, 2 behind 1): none covers another, in
  // no count pin, each still on the ground where it was put.
  const nums = [[0, 0], [4, 3], [9, -2], [60, 0]].map(([x, y], i) => { const m = L.marker(at(x - 40, 90 + y), { tfLabel: true, interactive: false, icon: L.divIcon({ className: "", html: `<div style="position:absolute;transform:translate(-50%,-50%);width:26px;height:22px">${i + 1}</div>`, iconSize: [0, 0] }) }); lay.addLayer(m); return m; });
  PS.run();
  const nb = nums.map((m) => m._icon.firstElementChild.getBoundingClientRect()), covers = [];
  nb.forEach((a, i) => nb.forEach((b, j) => { if (j > i && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) covers.push(`${i + 1} and ${j + 1}`); }));
  // The same on native 3D's own tilted screen, which is sent PS.spot of each.
  const cam0 = window.tfNativeCam, had0 = window.tfNative, N0 = had0 || (window.tfNative = {}), open0 = N0.isOpen, mid = map.getCenter();
  N0.isOpen = () => true; window.tfNativeCam = () => ({ lat: mid.lat, lon: mid.lng, zoom: map.getZoom() - 1, pitch: 60, bearing: 30 });
  PS.run();
  const V = PS.view(), np = nums.map((m) => V.to(map.latLngToContainerPoint(PS.spot(m)))), nativeCovers = [];
  np.forEach((a, i) => np.forEach((b, j) => { if (j > i && Math.abs(a.x - b.x) < 20 && Math.abs(a.y - b.y) < 18) nativeCovers.push(`${i + 1} and ${j + 1}`); }));
  N0.isOpen = open0; if (!had0) delete window.tfNative; window.tfNativeCam = cam0;
  PS.run();
  const numbers = { nativeCovers, covers, lone: !nums[3]._tfShift, far: Math.max(...nums.map((m) => (m._tfShift ? Math.hypot(m._tfShift.x, m._tfShift.y) : 0))) };
  const pa = cp(A), pb = cp(B), groups = [];
  const o1 = cp(opens[0]), o2 = cp(opens[1]);
  // (only the stand-ins' groups: real pins around them may group too)
  const ours = (l) => { const b = l.options.tfGroup, a = sameAt, z = at(90, 20); return b && [a, z].some((q) => q.lat >= b[0] - 1e-4 && q.lat <= b[2] + 1e-4 && q.lng >= b[1] - 1e-4 && q.lng <= b[3] + 1e-4); };
  map.eachLayer((l) => { if (l.options && l.options.tfGroupPin && ours(l)) groups.push(l); });
  const label = (g) => (g._icon ? g._icon.textContent.trim() : "");
  const out = {
    numbers, side: lone.options.side, hitOk: !!(lone._point && lone._containsPoint(lone._point.add([19, 19]))),
    pair: { dx: pb.x - pa.x, dy: pb.y - pa.y, ground: A.getLatLng().equals(at(-100, -150), 1e-9), aShift: !!A._tfShift, bShift: !!B._tfShift },
    openGap: Math.max(Math.abs(o1.x - o2.x), Math.abs(o1.y - o2.y)),
    hidden: four.filter((l) => PS.hidden(l)).length + three.filter((l) => PS.hidden(l)).length, groups: groups.map(label).sort(),
  };
  // Native 3D open: the pair gets more room.
  const had = window.tfNative, N = had || (window.tfNative = {}), was = N.isOpen;
  N.isOpen = () => true; PS.run(); await wait(60);
  out.nativeDx = cp(B).x - cp(A).x;
  N.isOpen = was; if (!had) delete window.tfNative;
  PS.run(); await wait(60);
  // Pins on one spot can't come apart by zooming: a tap on their group's pin opens them in a ring, none touching.
  // (found again: the runs above can make the group pins anew, and a tap on an old one does nothing)
  let g4 = null;
  map.eachLayer((l) => { if (l.options && l.options.tfGroupPin && ours(l) && label(l) === "4") g4 = l; });
  if (g4) { g4.fire("click", { latlng: g4.getLatLng() }); await wait(150); }
  out.ringHidden = four.filter((l) => PS.hidden(l)).length;
  const pts = four.map(cp);
  let closest = 1e9;
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) closest = Math.min(closest, Math.max(Math.abs(pts[i].x - pts[j].x), Math.abs(pts[i].y - pts[j].y)));
  out.ringGap = closest;
  // Pins a few px apart: a tap on their group's pin zooms in until they come apart.
  let g3 = null;
  map.eachLayer((l) => { if (l.options && l.options.tfGroupPin && ours(l) && label(l) === "3") g3 = l; });   // (made again when the ring opened)
  const z0 = map.getZoom();
  if (g3) {
    g3.fire("click", { latlng: g3.getLatLng() });
    await new Promise((r) => { const t = setTimeout(r, 3000); map.once("zoomend", () => { clearTimeout(t); setTimeout(r, 200); }); });
    out.zoomed = map.getZoom() - z0;
    PS.run();
    out.apart = three.filter((l) => PS.hidden(l)).length === 0;
  }
  // The dark ring: html pins (box-shadow) and canvas pins (a dark pixel just outside the white edge).
  const pinEl = lone._map && B._icon ? B._icon.querySelector(".tf-pin") : null;
  out.htmlRing = pinEl ? getComputedStyle(pinEl).boxShadow : "";
  const cv = window.tfPinCanvas("sled", "#c2255c", 28, 1), cg = cv && cv.getContext("2d");
  if (cg) { const d = cg.getImageData(4, Math.round(cv.height / 2), 1, 1).data; out.canvasRing = { a: d[3], dark: Math.max(d[0], d[1], d[2]) }; }
  // A red closure pin (closures.js) in a group: the mark, and native 3D's picture of it.
  map.setZoom(z0, { animate: false });
  const shutAt = at(-90, -20), closed = L.marker(shutAt, { title: "Closed park", icon: L.divIcon({ className: "", html: window.tfPin(window.tfLine("⚠", 16), { c: "#e5484d", size: "sm", cls: "cl-pin bad" }), iconSize: [28, 28], iconAnchor: [14, 14] }) });
  closed.on("click", () => {}); lay.addLayer(closed); dot(shutAt, "C1"); dot(shutAt, "C2");
  PS.run(); await wait(120);
  const groupOf = (q) => { let g = null; map.eachLayer((l) => { const b = l.options && l.options.tfGroupPin && l.options.tfGroup; if (b && q.lat >= b[0] - 1e-4 && q.lat <= b[2] + 1e-4 && q.lng >= b[1] - 1e-4 && q.lng <= b[3] + 1e-4) g = l; }); return g; };
  const gs = groupOf(shutAt), g0 = groupOf(three[0].getLatLng()), mark = gs && gs._icon.querySelector(".tf-shut");
  out.shut = { hidden: PS.hidden(closed), text: gs ? label(gs) : "", mark: mark ? { bg: getComputedStyle(mark).backgroundColor, sign: !!mark.querySelector("svg"), w: mark.offsetWidth } : null, title: gs ? gs.options.title : "", name: gs ? gs.options.tfName : "",
    plain: g0 ? !!g0._icon.querySelector(".tf-shut") : null };
  lay.remove(); PS.run();
  return out;
}

// On the website's 3D map: a red closure pin and two others on one spot are a count pin with the red mark (alex 2026-12-26).
// Returns a problem, or "".
export async function pinShut3dProbe() {
  const L = window.L, map = window.tfLeaflet, lay = L.layerGroup().addTo(map), mid = map.latLngToContainerPoint(map.getCenter());
  // (60 px beside the middle: the map opens on the phone's own location, and a flat pin on the very spot of a marker the
  // 3D map already has, the location dot, is not copied there)
  const at = map.containerPointToLatLng([mid.x + 60, mid.y]);
  const pin = (icon, o, title) => { const m = L.marker(at, { title, icon: L.divIcon({ className: "", html: window.tfPin(window.tfLine(icon, 16), { size: "sm", ...o }), iconSize: [28, 28], iconAnchor: [14, 14] }) }); m.on("click", () => {}); lay.addLayer(m); };
  pin("⚠", { c: "#e5484d", cls: "cl-pin bad" }, "Closed park"); pin("⚠", { c: "#f5a524" }, "P1"); pin("⚠", { c: "#f5a524" }, "P2");
  const seen = () => !!document.querySelector("#map3d .maplibregl-marker .tf-pin-group > .tf-shut");
  for (let i = 0; i < 100 && !seen(); i++) await new Promise((r) => setTimeout(r, 100));
  const ok = seen(), groups = [...document.querySelectorAll("#map3d .tf-pin-group")].map((e) => e.textContent.trim()).join(", ");
  lay.remove();
  return ok ? "" : `on the website's 3D map a closed park inside a count pin has no red mark (count pins there: ${groups || "none"})`;
}

// The problems in a probe's answer.
export function pinSpreadProblems(r) {
  if (!r || r.err) return [r ? r.err : "no answer"];
  const p = [];
  if (r.numbers.covers.length) p.push(`a planned route's numbers cover each other: ${r.numbers.covers.join(", ")}`);
  if (r.numbers.nativeCovers.length) p.push(`a planned route's numbers cover each other in native 3D: ${r.numbers.nativeCovers.join(", ")}`);
  if (!r.numbers.lone) p.push("a planned route's number with nothing near it was moved off its spot");
  if (r.numbers.far > 60) p.push(`a planned route's number was moved ${Math.round(r.numbers.far)} px off its spot`);
  if (r.side < 28) p.push(`a pin asked at 18 px is drawn at ${r.side} px (28 px at least)`);
  if (!r.hitOk) p.push("a tap 19 px from a pin's middle misses it (its tap area must be 40 px)");
  if (!r.pair.aShift || !r.pair.bShift) p.push("two pins 3 px apart were not moved side by side");
  if (Math.abs(r.pair.dy) > 1) p.push(`two pins side by side are not level (${Math.round(r.pair.dy)} px)`);
  if (r.pair.dx < 28) p.push(`two pins side by side still touch (${Math.round(r.pair.dx)} px between their middles)`);
  if (!r.pair.ground) p.push("a pin's spot on the ground moved");
  if (r.hidden !== 7) p.push(`four pins on one spot and three 2 px apart: ${r.hidden} of 7 put in their groups`);
  if (r.groups.join() !== "3,4") p.push(`they must show two pins, with "4" and "3" (got ${JSON.stringify(r.groups)})`);
  if (!(r.zoomed >= 1)) p.push("a tap on the group's pin didn't zoom in");
  else if (!r.apart) p.push("zoomed in from a group's pin, its pins are still grouped");
  if (r.ringHidden) p.push(`a tap on the pin of four on one spot left ${r.ringHidden} hidden (they open in a ring)`);
  if (!(r.openGap >= 28)) p.push(`two open pins in one group sit on top of each other (${Math.round(r.openGap)} px apart)`);
  if (!(r.ringGap >= 28)) p.push(`pins opened in a ring still touch (${Math.round(r.ringGap)} px apart)`);
  if (!/rgba\(0, 0, 0, 0\.[4-9]\d*\) 0px 0px 0px 1\.5px/.test(r.htmlRing || "")) p.push(`an html pin has no dark ring round its white edge (box-shadow: ${r.htmlRing || "none"})`);
  if (!r.canvasRing || r.canvasRing.a < 120 || r.canvasRing.dark > 60) p.push(`a canvas pin has no dark ring round its white edge (${JSON.stringify(r.canvasRing || null)})`);
  if (!(r.nativeDx >= 28 * 1.4)) p.push(`under native 3D two pins side by side are ${Math.round(r.nativeDx)} px apart (the native map shows them up to 1.4x closer: ${Math.round(28 * 1.4)} px at least)`);
  const s = r.shut || {};
  if (!s.hidden || !s.mark) p.push(`a closed park inside a count pin has no red mark on it (${JSON.stringify(s)})`);
  else {
    if (s.mark.bg !== "rgb(229, 72, 77)" || !s.mark.sign || s.mark.w < 16) p.push(`the closure mark isn't the closure pin's red sign: ${JSON.stringify(s.mark)}`);
    if (!/closure notice|avis de fermeture/.test(s.title)) p.push(`the count pin's name doesn't say there is a closure: "${s.title}"`);
    if (/closure|fermeture/.test(s.name || "closure")) p.push(`the name native 3D writes under the count pin isn't the short one: "${s.name}"`);
  }
  if (s.plain !== false) p.push(s.plain == null ? "the three pins with no closure weren't one count pin again" : "a count pin with no closure in it has the closure mark");
  return p;
}
