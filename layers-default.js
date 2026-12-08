// "Default layers" in Layers, every sport (alex 2026-12-08: "in every sport we should have a button in layer 'default' to
// come back at all the default layer"). One tap puts the sport's map style and every switch in Layers back to how a new
// device opens that sport, by tapping the switches that differ (so each switch's own code runs as when a rider taps it).
// FIRST is each sport's first-open set: the phone test ("Default layers matches a new device") opens every sport on a
// new device and fails when the two differ, so a change to a sport's first-open layers must change FIRST too.
(() => {
  "use strict";
  if (window.tfLayersDefault) return;
  const FIRST = {
    mtb: { base: "osm", on: ["allBtn", "parkBtn"] },
    ski: { base: "winter", on: ["k=tour", "camsBtn", "k=snowmobile", "liftsBtn", "uphillBtn", "slackBtn"] },
    hike: { base: "sat", on: ["satNamesBtn", "layer=trails", "layer=start", "layer=sleep", "layer=see"] },
    fish: { base: "sat", on: ["satNamesBtn", "k=gauges", "k=stocked", "k=hidden", "k=access", "k=launch", "k=tides", "k=areas"] },
    hunt: { base: "sat", on: ["satNamesBtn", "k=zones", "k=rules", "k=wind"] },
    moto: { base: "advtopo", on: ["layer=reports", "layer=ferry", "roadsBtn", "closeBtn"] },
  };
  // Not layers: settings and tools that only live in the same menu.
  const SKIP = new Set(["tilt3dBtn", "photoBtn", "offlineBtn", "layersDefBtn"]);
  const menu = () => document.getElementById("layersMenu");
  const keyOf = (x) => x.id || Object.entries(x.dataset).map(([k, v]) => `${k}=${v}`).join(",");
  const isOn = (x) => (x.tagName === "INPUT" ? x.checked : x.getAttribute("aria-pressed") === "true");
  // The switches this sport shows in Layers (hidden ones belong to other sports or seasons).
  function switches() {
    const m = menu();
    if (!m) return [];
    return [...m.querySelectorAll("button[aria-pressed], input[type=checkbox]")].filter((x) => {
      if (x.disabled || SKIP.has(x.id) || x.closest("#lmTiles, #lmLooks")) return false;
      for (let s = x; s && s !== m; s = s.parentElement) if (s.hidden || getComputedStyle(s).display === "none") return false;
      return !!keyOf(x);
    });
  }
  const sport = () => (document.getElementById("sport") || {}).value || "mtb";
  // What differs from the first-open set now (the phone test and the button's own state read it).
  function diff() {
    const f = FIRST[sport()];
    if (!f) return [];
    const on = new Set(f.on), out = switches().filter((x) => isOn(x) !== on.has(keyOf(x))).map(keyOf);
    const tile = document.querySelector("#lmTiles [aria-checked=true]");
    if (tile && tile.dataset.base !== f.base && document.querySelector(`#lmTiles [data-base="${f.base}"]`)) out.push("base=" + tile.dataset.base);
    return out;
  }
  function apply() {
    const f = FIRST[sport()];
    if (!f) return;
    const on = new Set(f.on), list = switches();
    // Off first, then on: the layers that colour the whole ground go one at a time.
    list.filter((x) => isOn(x) && !on.has(keyOf(x))).forEach((x) => x.click());
    list.filter((x) => !isOn(x) && on.has(keyOf(x))).forEach((x) => x.click());
    const tile = document.querySelector(`#lmTiles [data-base="${f.base}"]`);
    if (tile && tile.getAttribute("aria-checked") !== "true") tile.click();
    sync();
  }
  const btn = document.getElementById("layersDefBtn");
  // Greyed out while everything already is the default, so the tap always does something.
  function sync() { if (btn) btn.disabled = !diff().length; }
  if (btn) {
    btn.addEventListener("click", apply);
    let q = 0;
    const m = menu();
    const soon = () => { clearTimeout(q); if (m && !m.hidden) q = setTimeout(sync, 150); };   // only while Layers is open
    if (m) {
      new MutationObserver(soon).observe(m, { attributes: true, attributeFilter: ["hidden"] });   // Layers opened
      new MutationObserver(soon).observe(m, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-pressed", "aria-checked", "hidden"] });
      m.addEventListener("change", soon);
    }
    window.addEventListener("tf:sport", soon);
    soon();
  }
  window.tfLayersDefault = { FIRST, diff, apply, switches, keyOf };
})();
