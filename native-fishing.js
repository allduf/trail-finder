// Fishing in the iPhone's native 3D (native-map.js, alex only for now; native 3D parity step 5, alex 2026-11-20: every
// web feature the same on the phone, in native 3D). The fishing dots and the zone outlines already go over with the
// trails; this sends the rest of what the web 3D map draws for Fishing (fishing.js tfFish.native3d): zone, park and
// boating-zone fills and names, the picked spot, the water colours, creeks from further away, Crown land and lake depth
// lines. NativeFishing.swift (ios-app/plugins/TrailMap) draws them. On the website, and in app builds without native
// 3D, this file does nothing. Other sports send empty parts (nothing drawn).
(() => {
  "use strict";
  const N = window.tfNative;
  if (!N || !N.addLayer) return;   // the website, or an older cached native-map.js
  const PARTS = { fish: "main", "fish-creeks": "creeks", "fish-depth": "depth" };
  // Adventure moto's Crown land goes in "main" too (ADV bug hunt K5): NativeFishing draws its "crown" list in any sport.
  // Outside Fishing, Fishing's parts are empty, so Adventure moto's answer (null outside it) comes first.
  const moto = () => (window.tfMoto && window.tfMoto.crown3d ? window.tfMoto.crown3d() : null);
  // With fishing.js not loaded yet: an empty "main" all the same, so leaving Adventure moto clears its Crown land.
  const EMPTY = JSON.stringify({ fills: { type: "FeatureCollection", features: [] }, names: { type: "FeatureCollection", features: [] }, pin: { type: "FeatureCollection", features: [] }, water: {}, crown: [], depth: null });
  const get = (part) => (part === "main" && moto()) || (window.tfFish && window.tfFish.native3d ? window.tfFish.native3d(part) : part === "main" ? EMPTY : null);
  const last = {}, ready = {};
  // ready: a part already worked out by the listener below, so send() doesn't build it twice.
  for (const [key, part] of Object.entries(PARTS)) N.addLayer(key, () => (last[key] = key in ready ? ready[key] : get(part)));
  // fishing.js fires tf:fishnative whenever what it draws changes (the hidden flat map follows the native one): once
  // it settles, only the parts that changed are sent again.
  let wait = 0;
  window.addEventListener("tf:fishnative", () => {
    if (!N.isOpen || !N.isOpen()) return;
    clearTimeout(wait);
    wait = setTimeout(() => {
      if (!N.isOpen()) return;
      for (const [key, part] of Object.entries(PARTS)) {
        const d = get(part);
        if (d === last[key]) continue;
        ready[key] = d;
        N.send(key);
        delete ready[key];
      }
    }, 350);
  });
})();
