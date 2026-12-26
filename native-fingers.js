// Two-finger measure in the apps' own 3D map (NativeFingers.swift, NativeFingers.java; the web map's is
// finger-measure.js): the page sends its words, in the page's language. Builds that ask for it ("fingersAt" { n, a, b },
// the two spots of ground) also get the height difference between them, worked out as on the web map. On the website
// tfNative doesn't exist and this file does nothing.
(() => {
  "use strict";
  const N = window.tfNative;
  if (!N || !N.addLayer) return;
  const t = (s) => (window.tfLang && window.tfLang.t ? window.tfLang.t(s) : s);
  const words = { line: t("straight line") };
  N.addLayer("fingers", () => JSON.stringify(words));
  if (N.on && N.post) N.on("fingersAt", async (e) => {
    const F = window.tfFingers;
    if (!F || !F.rise || !Array.isArray(e.a) || !Array.isArray(e.b)) return;
    const rise = await F.rise({ lat: e.a[0], lng: e.a[1] }, { lat: e.b[0], lng: e.b[1] });
    N.post("fingers", JSON.stringify({ ...words, n: e.n, rise }));
  });
})();
