// "Default layers" in Layers, every sport (alex 2026-12-08: "in every sport we should have a button in layer 'default' to
// come back at all the default layer"). One tap puts the sport's map style and every switch in Layers back to how a new
// device opens that sport, by tapping the switches that differ (so each switch's own code runs as when a rider taps it).
// FIRST is each sport's first-open set: the phone test ("Default layers matches a new device") opens every sport on a
// new device and fails when the two differ, so a change to a sport's first-open layers must change FIRST too. It is the
// signed-out set at the test's date (Skiing's signed-in start set is the same, PR #929).
(() => {
  "use strict";
  if (window.tfLayersDefault) return;
  const FIRST = {
    mtb: { base: "osm", on: ["allBtn", "parkBtn"] },
    ski: { base: "winter", on: ["k=tour", "camsBtn", "k=snowmobile", "k=club", "k=sledzone", "k=glacier", "liftsBtn", "uphillBtn", "slackBtn",
      "jpSnowBtn", "skiCamperBtn"] },   // in Japan only (hidden elsewhere): Default layers turned both off there (phone test round 6)
    hike: { base: "sat", on: ["satNamesBtn", "layer=trails", "layer=start", "layer=sleep", "layer=see"] },
    fish: { base: "sat", on: ["satNamesBtn", "k=stocked", "k=access", "k=launch", "k=areas", "fnLandBtn"] },
    hunt: { base: "sat", on: ["satNamesBtn", "k=zones", "k=rules", "k=fn", "k=wind"] },
    moto: { base: "advtopo", on: ["layer=reports", "layer=ferry", "roadsBtn", "closeBtn", "fnLandBtn"] },
  };
  // Not layers: settings and tools that only live in the same menu (Plan a route and Bike trip on a computer), and
  // MTB's Trail colours (a colour choice, kept as the Key has it).
  // Satellite Names goes with the map style (below).
  const SKIP = new Set(["tilt3dBtn", "photoBtn", "offlineBtn", "layersDefBtn", "satNamesBtn", "planBtn", "bkTripBtn"]);
  const menu = () => document.getElementById("layersMenu");
  const keyOf = (x) => x.id || Object.entries(x.dataset).map(([k, v]) => `${k}=${v}`).join(",");
  const isOn = (x) => (x.tagName === "INPUT" ? x.checked : x.getAttribute("aria-pressed") === "true");
  // A group folded under its heading (tips.js, a new device's Layers) still counts: it's only tucked away.
  const shown = (x, m) => { for (let s = x; s && s !== m; s = s.parentElement) if (s.hidden || (getComputedStyle(s).display === "none" && !s.classList.contains("lm-folded"))) return false; return true; };
  // The switches this sport shows in Layers (hidden ones belong to other sports or seasons).
  function switches() {
    const m = menu();
    if (!m) return [];
    return [...m.querySelectorAll("button[aria-pressed], input[type=checkbox]")].filter((x) => !x.disabled && !SKIP.has(x.id) && !x.closest("#lmTiles, #lmLooks, #lmColours") && shown(x, m) && !!keyOf(x));
  }
  const sport = () => (document.getElementById("sport") || {}).value || "mtb";
  // With no signal on the saved offline map, the map style is left alone (an online style can't load there).
  const offlineMap = () => !navigator.onLine && (document.getElementById("basemap") || {}).value === "vector";
  // What differs from the first-open set now (the phone test and the button's own state read it).
  function diff() {
    const f = FIRST[sport()];
    if (!f) return [];
    const on = new Set(f.on), out = switches().filter((x) => isOn(x) !== on.has(keyOf(x))).map(keyOf);
    if (!offlineMap()) {
      const tile = document.querySelector("#lmTiles [aria-checked=true]");
      if (tile && tile.dataset.base !== f.base && document.querySelector(`#lmTiles [data-base="${f.base}"]`)) out.push("base=" + tile.dataset.base);
      const names = document.getElementById("satNamesBtn");
      if (on.has("satNamesBtn") && names && shown(names, menu()) && !isOn(names)) out.push("satNamesBtn");
    }
    return out;
  }
  function apply() {
    const f = FIRST[sport()];
    if (!f) return;
    const on = new Set(f.on);
    // One switch at a time, reading the list again after each: a tap can redraw a sport's list (its old switches are gone)
    // or bring back layers a ground colour had turned off (Skiing). Off first: the ground colours go one at a time.
    for (let n = 0; n < 80; n++) {
      const list = switches();
      const x = list.find((y) => isOn(y) && !on.has(keyOf(y))) || list.find((y) => !isOn(y) && on.has(keyOf(y)));
      if (!x) break;
      x.click();
    }
    if (!offlineMap()) {
      // Satellite with names on a new device: the Satellite tile picks names from this setting (index.html satPick).
      if (on.has("satNamesBtn")) try { if (localStorage.getItem("tf:satNames") !== "true") { localStorage.setItem("tf:satNames", "true"); window.dispatchEvent(new Event("tf:setting")); } } catch {}
      const tile = document.querySelector(`#lmTiles [data-base="${f.base}"]`);
      const names = document.getElementById("satNamesBtn");
      if (tile && tile.getAttribute("aria-checked") !== "true") tile.click();
      else if (on.has("satNamesBtn") && names && shown(names, menu()) && !isOn(names)) names.click();
    }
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
