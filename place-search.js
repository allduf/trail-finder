// Search a place: a town, a mountain, a range, a lake or a region ("Chic-Chocs", "Gaspésie", "Rogers Pass") and jump
// the map there (alex 2026-10-26: "add search a regions or area"). Used by Skiing's find box (winter.js), the "Go to a
// place" box in Hunting, Fishing and Adventure moto, and Adventure moto's Plan a route ("type where we want to go").
// Places come from OpenStreetMap's Nominatim (and Komoot's Photon when Nominatim finds nothing in Canada), asked only
// when the person presses Go or Enter (Nominatim's rules: no search-as-you-type, at most one ask a second), Canada
// before elsewhere. A sport can add its
// own places that show while typing (Skiing: the backcountry areas of data/ski-areas.json). GPS points ("50.1, -122.9")
// work too.
(() => {
  "use strict";
  const map = window.tfLeaflet;
  if (!map || !window.L || window.tfPlaceSearch) return;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  // For alex's usage page (usage.js): what is asked or searched, and how many answers came back.
  const logUse = (...a) => (window.tfUse ? window.tfUse(...a) : (window.tfUseQ = window.tfUseQ || []).push(a));

  const css = document.createElement("style");
  css.textContent = `
.ps-box { display: flex; flex-direction: column; gap: 6px; }
.ps-row { display: flex; gap: 6px; }
.ps-in { flex: 1; min-width: 0; font: inherit; font-size: 16px; box-sizing: border-box; padding: 9px 12px 9px 34px; border: 1px solid var(--line); border-radius: 12px; color: var(--fg);
  background: var(--panel) no-repeat 11px 50% / 16px url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2.2'%3E%3Cpath d='M12 21.5s6.5-5.8 6.5-11.2a6.5 6.5 0 1 0-13 0c0 5.4 6.5 11.2 6.5 11.2z'/%3E%3Ccircle cx='12' cy='10.3' r='2.4'/%3E%3C/svg%3E"); }
.ps-go { font: inherit; font-size: .88rem; font-weight: 700; padding: 0 14px; border-radius: 12px; border: 1px solid transparent; background: var(--cta, var(--accent)); color: var(--cta-fg, #fff); cursor: pointer; }   /* the same "Search" button as MTB's in every sport (alex 2026-11-25) */
.ps-msg { margin: 0; color: var(--muted); font-size: .78rem; }
.ps-msg:empty { display: none; }
ul.ps-hits { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; border: 1px solid var(--line); border-radius: 12px; overflow: hidden; background: var(--panel); }
ul.ps-hits:empty { display: none; }
.ps-hits li + li { border-top: 1px solid var(--line); }
.ps-hits button, .ps-place { all: unset; box-sizing: border-box; width: 100%; display: flex; align-items: center; gap: 10px; padding: 10px 10px; cursor: pointer; min-height: 44px; }
.ps-hits button:hover, .ps-hits button:focus-visible, .ps-place:hover, .ps-place:focus-visible { background: var(--chip); }
.ps-hits .ps-past { display: flex; align-items: center; justify-content: space-between; padding: 2px 4px 2px 10px; font-size: .78rem; font-weight: 700; color: var(--muted); }
.ps-hits .ps-past button { width: auto; min-height: 40px; padding: 0 10px; color: var(--ink-link, #1f5fe0); border-radius: 10px; }
.ps-ic { width: 24px; height: 24px; flex: none; border-radius: 50%; display: grid; place-items: center; font-size: 13px; background: var(--chip); }
.ps-tx { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.ps-tx b { font-weight: 650; font-size: .92rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ps-tx small { color: var(--muted); font-size: .76rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ps-more { color: var(--ink-link, #1f5fe0); font-weight: 700; font-size: .88rem; }
.ps-pin { position: relative; width: 0; height: 0; cursor: pointer; }
.ps-pin-dot { position: absolute; left: -15px; top: -40px; width: 30px; height: 40px; filter: drop-shadow(0 2px 3px rgba(0,0,0,.55)); }
.ps-pin-name { position: absolute; left: 0; bottom: 44px; transform: translateX(-50%); display: flex; align-items: center; gap: 6px; white-space: nowrap; max-width: 240px;
  font: 700 13px/1.2 var(--font-body, system-ui); color: #111; background: #fff; padding: 4px 6px 4px 9px; border-radius: 9px; box-shadow: 0 1px 5px rgba(0,0,0,.45); }
.ps-pin-tx { overflow: hidden; text-overflow: ellipsis; }
.ps-pin-x { flex: none; width: 16px; height: 16px; padding: 2px; border-radius: 50%; background: #e9e9ec; color: #333; box-sizing: border-box; }
`;
  document.head.append(css);

  // ---------- GPS points ----------
  // With letters or degrees, minutes and seconds, as signs, maps and other apps write them: "50.1 N 122.9 W",
  // "50°19'09"N 122°48'10"W" (O is west in French). They went to the place search, which found a street or nothing
  // (feature review 2026-12-25). Both halves need their letter.
  function parseDms(q) {
    const s = String(q).trim().toUpperCase().replace(/[′’]/g, "'").replace(/[″“”]|''/g, '"');
    const num = String.raw`(\d{1,3}(?:\.\d+)?)\s*(?:°\s*(?:(\d{1,2}(?:\.\d+)?)\s*'\s*(?:(\d{1,2}(?:\.\d+)?)\s*"\s*)?)?)?`, L = "([NSEWO])", gap = String.raw`\s*[,;]?\s*`;
    const val = (d, min, sec) => +d + (+min || 0) / 60 + (+sec || 0) / 3600;
    // The letters after the numbers, or before them.
    let m = new RegExp(`^${num}${L}${gap}${num}${L}$`).exec(s), p = null;
    if (m) p = [{ L: m[4], v: val(m[1], m[2], m[3]) }, { L: m[8], v: val(m[5], m[6], m[7]) }];
    else if ((m = new RegExp(`^${L}\\s*${num}${gap}${L}\\s*${num}$`).exec(s))) p = [{ L: m[1], v: val(m[2], m[3], m[4]) }, { L: m[5], v: val(m[6], m[7], m[8]) }];
    if (!p) return null;
    if (/[EWO]/.test(p[0].L)) p.reverse();
    if (!/[NS]/.test(p[0].L) || !/[EWO]/.test(p[1].L) || p[0].v > 90 || p[1].v > 180) return null;
    return [p[0].L === "S" ? -p[0].v : p[0].v, p[1].L === "E" ? p[1].v : -p[1].v];
  }
  function parseGps(q) {
    const m = String(q).trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:\.\d+)?)$/);
    if (!m) return parseDms(q);
    const lat = +m[1], lon = +m[2];
    return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [lat, lon] : null;
  }

  // ---------- Nominatim ----------
  // One plain word for what a place is, from Nominatim's kind of place.
  const KIND = {
    city: ["Town", "🏘"], town: ["Town", "🏘"], village: ["Village", "🏘"], hamlet: ["Hamlet", "🏘"], municipality: ["Town", "🏘"], suburb: ["Neighbourhood", "🏘"], neighbourhood: ["Neighbourhood", "🏘"], locality: ["Place", "📍"],
    peak: ["Mountain", "▲"], volcano: ["Mountain", "▲"], mountain_range: ["Mountain range", "⛰"], ridge: ["Ridge", "⛰"], saddle: ["Pass", "⛰"], mountain_pass: ["Pass", "⛰"], glacier: ["Glacier", "❄"], valley: ["Valley", "⛰"], plateau: ["Plateau", "⛰"],
    state: ["Province", "🗺"], region: ["Region", "🗺"], county: ["Region", "🗺"], state_district: ["Region", "🗺"], district: ["Region", "🗺"],
    lake: ["Lake", "💧"], water: ["Lake", "💧"], reservoir: ["Lake", "💧"], river: ["River", "💧"], bay: ["Bay", "💧"], strait: ["Water", "💧"], island: ["Island", "🏝"],
    national_park: ["Park", "🌲"], protected_area: ["Park", "🌲"], park: ["Park", "🌲"], nature_reserve: ["Park", "🌲"], forest: ["Forest", "🌲"], wood: ["Forest", "🌲"],
    aerodrome: ["Airport", "✈"], train_station: ["Train station", "🚆"],
    ski: ["Ski area", "⛷"], winter_sports: ["Ski area", "⛷"], alpine_hut: ["Hut", "🛖"], wilderness_hut: ["Hut", "🛖"], camp_site: ["Campground", "⛺"],
  };
  // Shops, bars, streets and buildings aren't places to go to: "Chic-Chocs" found a bar in Cyprus first.
  const JUNK = /^(amenity|shop|highway|building|office|craft|railway|man_made|emergency|healthcare|club|aeroway|power|telecom)$/;
  // Airports and train stations are places to go to (Japan second look Z7, 2027-01-01: "New Chitose Airport" found nothing).
  const stop = (k, v) => (k === "aeroway" && v === "aerodrome" ? v : k === "railway" && /^(station|halt)$/.test(v || "") ? "train_station" : "");
  const kindOf = (...ks) => { for (const x of ks) if (x && KIND[x]) return KIND[x]; const t = ks.find(Boolean); return [t ? t.replace(/_/g, " ").replace(/^./, (x) => x.toUpperCase()) : "Place", "📍"]; };
  const cache = new Map();
  const turn = { nom: { last: 0, q: Promise.resolve() }, pho: { last: 0, q: Promise.resolve() } };
  // At most one ask a second to each service.
  function ask(who, url, headers) {
    const t = turn[who];
    const p = t.q.then(async () => {
      const wait = t.last + 1100 - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      t.last = Date.now();
      const res = await fetch(url, { headers });
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    });
    t.q = p.catch(() => {});
    return p;
  }
  // OpenStreetMap's Nominatim: exact names, with outlines.
  async function nominatim(q, b) {
    const hits = await ask("nom", "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=10&addressdetails=1&viewbox="
      + [b.getWest(), b.getNorth(), b.getEast(), b.getSouth()].map((v) => v.toFixed(2)).join(",") + "&q=" + encodeURIComponent(q), { "Accept-Language": "en,fr" });
    return hits.filter((h) => !JUNK.test(h.category) || stop(h.category, h.type)).map((h) => {
      const a = h.address || {}, bb = (h.boundingbox || []).map(Number), name = h.name || (h.display_name || "").split(",")[0];
      return { name, kind: kindOf(stop(h.category, h.type) || h.type, h.addresstype, h.category), where: [[a.city, a.town, a.village, a.municipality, a.county, a.state_district, a.region].find((x) => x && x !== name), a.state, a.country_code !== "ca" && a.country],
        lat: +h.lat, lon: +h.lon, bb: bb.length === 4 ? bb : null, ca: a.country_code === "ca" };
    });
  }
  // Komoot's Photon (also OpenStreetMap): forgiving with half names and missing accents ("Chic-Chocs" finds the
  // Réserve faunique des Chic-Chocs). Asked when Nominatim finds nothing in Canada.
  // Outside Canada, names in English, not the local spelling: in Japan Photon's default is the Japanese name (2026-12-12,
  // alex's trip). English for French users too: Photon falls back from French to the local name, and Japanese places
  // rarely have a French one. Canada keeps Photon's own (local) names, as before.
  const inCanada = (c) => c.lat > 41.5 && c.lat < 84 && c.lng > -141.1 && c.lng < -52.5;
  const phLang = (c) => (inCanada(c) ? "" : "&lang=en");
  async function photon(q, c) {
    const j = await ask("pho", `https://photon.komoot.io/api/?limit=10&lat=${c.lat.toFixed(2)}&lon=${c.lng.toFixed(2)}${phLang(c)}&q=` + encodeURIComponent(q));
    return (j.features || []).filter((f) => (!JUNK.test(f.properties.osm_key) || stop(f.properties.osm_key, f.properties.osm_value)) && f.properties.name).map((f) => {
      const p = f.properties, e = p.extent, ll = f.geometry.coordinates;
      return { name: p.name, kind: kindOf(stop(p.osm_key, p.osm_value) || p.osm_value, p.type, p.osm_key), where: [[p.city, p.district, p.county].find((x) => x && x !== p.name), p.state, p.countrycode !== "CA" && p.country],
        lat: ll[1], lon: ll[0], bb: e && e.length === 4 ? [e[3], e[1], e[0], e[2]] : null, ca: p.countrycode === "CA" };
    });
  }
  // Places: { name, sub, ic, lat, lon, bb: [south, north, west, east] }, Canada first.
  function search(q) {
    q = String(q || "").trim();
    if (!q) return Promise.resolve([]);
    const gps = parseGps(q);
    if (gps) return Promise.resolve([{ name: `${gps[0].toFixed(5)}, ${gps[1].toFixed(5)}`, sub: "GPS point", ic: "📍", lat: gps[0], lon: gps[1], bb: null }]);
    const c = map.getCenter(), b = map.getBounds().pad(1);
    // The map's own country first (Canada; Japan while the map is in Japan, Japan report N7, 2026-12-16: "Niseko"
    // searched from Hokkaido listed Canadian places first). Cached per country, so a search kept from Canada isn't
    // reused in Japan.
    const inJp = (la, lo) => la > 24 && la < 46.5 && lo > 122 && lo < 146.5, mapJp = inJp(c.lat, c.lng);
    const home = (x) => +(mapJp ? inJp(x.lat, x.lon) : !!x.ca);
    const k = (mapJp ? "jp:" : "") + q.toLowerCase();
    if (cache.has(k)) return cache.get(k);
    const p = (async () => {
      const find = async (q) => {
        let hits = await nominatim(q, b).catch(() => null);
        if (!hits || !hits.some((h) => home(h))) {
          const more = await photon(q, c).catch(() => null);
          if (!hits && !more) throw new Error("offline");
          hits = [...(hits || []), ...(more || [])];
        }
        return hits;
      };
      let hits = await find(q);
      // No place in the map's own country: asked once more with the place's name alone, before words about what to see
      // there (Skiing bug hunt 2026-12-17, N8: "Revelstoke lift status" from Whistler flew to a "Revelstoke" in Boise, Idaho).
      // Only those words at the end, and only a home place named just that ("Mount Snow" in Vermont is never cut to a
      // "Mount" nearby); the first hits stay in the list after it (review of the hunt).
      const bare = q.replace(/(?:\s+(?:lifts?|status|conditions?|weather|snow|avalanche|forecast|report|webcams?|cams?|parking|trails?|runs?|map|today))+\s*$/i, "").trim();
      if (!hits.some((h) => home(h)) && bare && bare !== q) {
        const again = await find(bare).catch(() => null), same = (h) => home(h) && String(h.name || "").toLowerCase() === bare.toLowerCase();
        if (again && again.some(same)) hits = [...again.filter(same), ...hits];
      }
      const kept = [];
      // Places taken off by hand (hidden-places.js: Tom's Hut) aren't found either.
      if (window.tfHiddenPlace) hits = hits.filter((h) => !window.tfHiddenPlace(h));
      return hits.map((h, i) => {
        const far = Math.hypot(h.lat - c.lat, (h.lon - c.lng) * Math.cos((c.lat * Math.PI) / 180));
        const where = h.where.filter((x) => x && x !== h.name).slice(-2);
        return { name: h.name, sub: [h.kind[0], ...where].join(" · "), kind: h.kind[0], ic: h.kind[1], lat: h.lat, lon: h.lon, bb: h.bb, ca: h.ca, far, i };
      })
        // The map's own country first (home, above); then the service's own order, except that a place much closer to the
        // map goes up.
        .sort((x, y) => (home(y) - home(x)) || (x.far < y.far / 4 && x.far < 3 ? -1 : y.far < x.far / 4 && y.far < 3 ? 1 : x.i - y.i))
        // The same name and kind close together once (a range is often mapped as several peaks, "Monts Chic-Chocs").
        .filter((x) => { if (kept.some((y) => y.name === x.name && y.kind === x.kind && Math.abs(y.lat - x.lat) + Math.abs(y.lon - x.lon) < 1)) return false; kept.push(x); return true; })
        .slice(0, 6);
    })();
    cache.set(k, p);
    p.catch(() => cache.delete(k));   // no signal: ask again next time
    return p;
  }

  // ---------- jump the map ----------
  // A town, range or region fits its outline; a peak or a point zooms in around it. Close in (alex 2026-11-03:
  // "Bromont expérience" landed with all of Granby in view): a resort or a peak fills the screen, a town shows its
  // streets. The 3D map sits one step further out than the flat map and is tilted, so in 3D one step closer still.
  function go(p, o = {}) {
    const d3 = document.querySelector("#map.is3d") ? 1 : 0;
    // Every place is a box fitted to the part of the map that shows (alex 2026-11-03: "make it so you actually see
    // it"; "Sky Pilot and Sea to Sky Gondola backcountry" showed the whole Squamish valley): its outline, or a square
    // its size around it (a backcountry area 5 km, a town 4 km, a peak or a point 2 km).
    let bb = p.bb && (p.bb[1] - p.bb[0] > 0.004 || p.bb[3] - p.bb[2] > 0.004) ? p.bb : null;
    if (!bb) {
      const km = o.km || p.km || ((o.zoom || p.zoom || 14) <= 12 ? 8 : 2), h = km / 2 / 111.32, w = h / Math.cos((p.lat * Math.PI) / 180);
      bb = [p.lat - h, p.lat + h, p.lon - w, p.lon + w];
    }
    // The phone sheet first, so the box fits above it.
    if (o.sheet !== false && window.tfSnapTo) window.tfSnapTo(o.sheet || "half");
    let b = L.latLngBounds([bb[0], bb[2]], [bb[1], bb[3]]);
    // A ridge, glacier or lake (an outline up to ~5 km): the spot found in the middle, where its pin goes, not the
    // outline's middle, which can be off it (Microwave Ridge's was 1 km away: in 3D its pin ended up past the top).
    if (p.lat != null && bb[1] - bb[0] < 0.05 && bb[3] - bb[2] < 0.08 && b.contains([p.lat, p.lon])) {
      const h = Math.max(p.lat - bb[0], bb[1] - p.lat), w = Math.max(p.lon - bb[2], bb[3] - p.lon);
      b = L.latLngBounds([p.lat - h, p.lon - w], [p.lat + h, p.lon + w]);
    }
    // The zoom where the box just fits what shows (rounded, not always down: a whole step out left the place small),
    // and the box's middle in the middle of what shows. The 3D map sits one step further out, so one step closer there.
    const pad = window.tfMapPad ? window.tfMapPad() : { tl: [0, 0], br: [0, 0] };
    const tl = L.point(pad.tl).add([20, 20]), br = L.point(pad.br).add([20, 20]), snap = map.options.zoomSnap;
    map.options.zoomSnap = 0;
    const fit = map.getBoundsZoom(b, false, tl.add(br));
    map.options.zoomSnap = snap;
    const z = Math.max(3, Math.min((o.maxZoom || 15) + d3, Math.round(fit + 0.2) + d3));
    const c = map.project(b.getCenter(), z).add([(br.x - tl.x) / 2, (br.y - tl.y) / 2]);
    // In 3D it's also looked at less tilted for a search, so the place fills the screen, not the far valleys behind it.
    if (d3 && window.tf3dSearchView) window.tf3dSearchView({ lat: b.getCenter().lat, lon: b.getCenter().lng, dy: (br.y - tl.y) / 2, km: (bb[1] - bb[0]) * 111.32 });
    map.setView(map.unproject(c, z), z, { animate: false });
    if (o.pin !== false) dropPin(o.pinAt || p);
  }

  // ---------- the place's pin ----------
  // A red pin with the place's name on the spot found, on the flat map and the 3D map (alex 2026-11-09, recording of a
  // search for Microwave Ridge: "it not clear where it is exactly": the ridge's name was one small label among the
  // peaks'). Every place searched gets it, a big town or a region too (alex 2026-11-18: "why sometime there is a marker
  // on the location you search for and sometime there is no marker": a town whose outline was over ~16 km tall, like
  // Squamish or Whistler from the place search, got none, and MTB's town search never had one). It sits on the spot
  // the search gives for the place (a town's centre, a region's labelled point). It stays until the next search, a tap
  // on it, or another sport.
  const PIN_SVG = `<svg class="ps-pin-dot" viewBox="0 0 30 40" aria-hidden="true"><path d="M15 39C15 39 28 24.5 28 14A13 13 0 0 0 2 14C2 24.5 15 39 15 39Z" fill="#e0262b" stroke="#fff" stroke-width="2.4"/><circle cx="15" cy="14" r="5" fill="#fff"/></svg>`;
  let pin2 = null, pin3 = null, pinAt = null;
  const pinEl = (p) => {
    const el = document.createElement("div");
    el.className = "ps-pin";
    el.title = p.name + " (tap to take the pin away)";
    // The x says a tap takes it away (alex 2026-11-18: "how do we make that marker disappear?"); a tap anywhere on it does.
    el.innerHTML = `<span class="ps-pin-name"><span class="ps-pin-tx">${esc(p.name)}</span><svg class="ps-pin-x" viewBox="0 0 12 12" aria-label="Take the pin away" role="img"><path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none"/></svg></span>${PIN_SVG}`;
    return el;
  };
  function clearPin() {
    if (pin2) pin2.remove();
    if (pin3) pin3.remove();
    pin2 = pin3 = pinAt = null;
  }
  function pin3d() {
    const gl = window.tf3dGl && window.tf3dGl();
    if (!pinAt || !gl || !window.maplibregl || (pin3 && pin3._map === gl)) return;
    if (pin3) pin3.remove();   // a new 3D map (it's made again after a long time away)
    const el = pinEl(pinAt);
    el.addEventListener("click", (e) => { e.stopPropagation(); clearPin(); });
    pin3 = new maplibregl.Marker({ element: el, anchor: "center", opacityWhenCovered: 1 }).setLngLat([pinAt.lon, pinAt.lat]).addTo(gl);
  }
  function dropPin(p) {
    clearPin();
    if (!p || !p.name || p.lat == null) return;
    pinAt = { name: p.name, lat: p.lat, lon: p.lon };
    // Its own layer above every other marker (fuel, camps, webcams...), which covered its name and took the tap meant
    // to take it away.
    if (!map.getPane("psPin")) map.createPane("psPin").style.zIndex = 680;
    pin2 = L.marker([p.lat, p.lon], { pane: "psPin", icon: L.divIcon({ className: "", html: pinEl(pinAt).outerHTML, iconSize: [0, 0], iconAnchor: [0, 0] }), zIndexOffset: 2000, title: p.name, keyboard: false })
      .on("click", (e) => { L.DomEvent.stopPropagation(e); clearPin(); }).addTo(map);
    pin3d();
  }
  window.addEventListener("tf:map3d", pin3d);   // the 3D map opened after the search
  window.addEventListener("tf:sport", clearPin);

  // ---------- towns while typing ----------
  // Every sport's box offers Canadian towns, places and parks as you type (fix list item 38, 2026-11-02: Hunting
  // showed nothing until Go), from the same GeoNames list as MTB's name box (data/places.json, loaded on the first
  // letter). Nominatim is still only asked on Go.
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  // ---------- typos ----------
  // alex 2026-11-03: "revol" found nothing (Revelstoke is spelled r-e-v-e-l). A name matches when the letters typed
  // are, give or take one slip (two from 9 letters), how the name or one of its words starts: a letter wrong, missing,
  // extra or two swapped. Shared by every sport's box (Skiing's resorts, routes and huts, Hiking's hikes, MTB's towns).
  const slipsOk = (len) => (len < 4 ? 0 : len < 9 ? 1 : 2);
  let edRow = [new Int32Array(40), new Int32Array(40), new Int32Array(40)];
  function edits(a, b, max) {
    const m = a.length, n = b.length;
    if (!m || !n) return Math.max(m, n);
    if (Math.abs(m - n) > max) return max + 1;
    if (edRow[0].length <= n) edRow = [0, 1, 2].map(() => new Int32Array(n * 2 + 1));
    let [p2, p, c] = edRow;
    for (let j = 0; j <= n; j++) p[j] = j;
    for (let i = 1; i <= m; i++) {
      c[0] = i; let low = i;
      for (let j = 1; j <= n; j++) {
        let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
        c[j] = v; if (v < low) low = v;
      }
      if (low > max) return max + 1;
      [p2, p, c] = [p, c, p2];
    }
    return p[n];
  }
  // How many slips between what's typed (q, plain letters) and the start of the name t or of one of its words;
  // -1 when too many. Both already plain (norm()).
  function slips(q, t) {
    const k = slipsOk(q.length);
    if (!k || !t) return -1;
    let best = k + 1;
    const tryAt = (w) => {
      if (w.length < q.length - k) return;
      for (let L = q.length - 1; L <= q.length + 1 && best; L++) if (L > 0 && L <= w.length) best = Math.min(best, edits(q, w.slice(0, L), Math.min(k, best)));
    };
    tryAt(t);
    if (best && t.includes(" ")) for (const w of t.split(" ")) { if (w.length >= 3) tryAt(w); if (!best) break; }
    return best <= k ? best : -1;
  }
  const PKIND = { t: ["Town", "🏘"], l: ["Place", "📍"], p: ["Park", "🌲"] };
  let towns = null, townsP = null;
  function loadTowns(then) {
    if (!townsP) townsP = fetch("data/places.json").then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((f) => { towns = ((f && f.places) || []).map(([name, lat, lon, prov, kind, pop]) => ({ name, lat, lon, prov, kind, pop: pop || 0, t: norm(name) })); });
    townsP.then(then);
  }
  function townHits(raw, n) {
    const q = norm(raw);
    if (!towns || q.length < 2) return [];
    const c = map.getCenter(), k = Math.cos((c.lat * Math.PI) / 180), out = [];
    for (const p of towns) {
      const s = p.t === q ? 3 : p.t.startsWith(q) ? 2 : q.length >= 4 && p.t.includes(" " + q) ? 1 : 0;
      if (s) out.push([p, s, Math.hypot(p.lat - c.lat, (p.lon - c.lng) * k)]);
    }
    // Nothing spelled that way: the towns one slip away ("revol" -> Revelstoke), only those that start most like
    // what's typed ("rev..." Revelstoke, not "res..." Resolute).
    if (!out.length && q.length >= 4) {
      const same = (w) => { let i = 0; while (i < w.length && w[i] === q[i]) i++; return i; };
      let most = 0;
      for (const p of towns) {
        const d = slips(q, p.t);
        if (d < 0) continue;
        const pre = Math.max(same(p.t), ...p.t.split(" ").map(same));
        most = Math.max(most, pre);
        out.push([p, 0.5 - d / 10, Math.hypot(p.lat - c.lat, (p.lon - c.lng) * k), pre]);
      }
      for (let i = out.length - 1; i >= 0; i--) if (out[i][3] < most) out.splice(i, 1);
    }
    // Exact names first, then the nearest of the bigger towns: a town near the map beats a big one far away.
    return out.sort((a, b) => b[1] - a[1] || (a[2] - b[2]) / 2 + Math.log10(1 + b[0].pop) - Math.log10(1 + a[0].pop)).slice(0, n).map(([p]) => {
      const kd = PKIND[p.kind] || PKIND.l;
      return { name: p.name, sub: [kd[0], p.prov].filter(Boolean).join(" · "), kind: kd[0], ic: kd[1], lat: p.lat, lon: p.lon, bb: null, zoom: p.kind === "t" ? 13 : 14, km: p.kind === "t" ? (p.pop > 50000 ? 10 : 4) : 0, ca: true };
    });
  }

  // ---------- every place while typing ----------
  // Mountains, lakes, rivers, parks and regions too, not only towns (alex 2026-11-03: "propose some location when you
  // start writing a search, for every sport"). Komoot's Photon is made for search-as-you-type and forgives slips;
  // asked once the typing pauses (0.45 s), at most once a second, Canadian places only while the map is in Canada.
  // live(q, then) gives what's already known for q and calls then() when Photon answers.
  const liveCache = new Map();
  let liveTimer = 0;
  const DROP_KIND = /^(house|houses|building|apartments|yes|residential|commercial|industrial|retail|farmyard|construction|hotel|motel|guest_house|hostel|apartment|attraction|artwork|information|museum|gallery|picnic_site|zoo|theme_park|aquarium|chalet)$/;
  function live(raw, then) {
    const q = norm(raw);
    if (q.length < 3 || parseGps(raw)) return [];
    if (window.tfCare && window.tfCare(raw)) { clearTimeout(liveTimer); return []; }   // words about suicide or self-harm go nowhere (ask.js)
    const got = liveCache.get(q);
    if (Array.isArray(got)) return got;
    if (got) return [];   // being asked
    clearTimeout(liveTimer);
    liveTimer = setTimeout(() => {
      if (liveCache.has(q)) return;
      liveCache.set(q, "asking");
      const c = map.getCenter(), inCa = c.lat > 41.5 && c.lat < 84 && c.lng > -141.1 && c.lng < -52.5;
      ask("pho", `https://photon.komoot.io/api/?limit=12&lat=${c.lat.toFixed(2)}&lon=${c.lng.toFixed(2)}${inCa ? "&bbox=-141.1,41.6,-52.5,83.2" : ""}${phLang(c)}&q=` + encodeURIComponent(raw.trim()))
        .then((j) => {
          const kept = [];
          const out = (j.features || []).filter((f) => { const p = f.properties; return p.name && (!JUNK.test(p.osm_key) || stop(p.osm_key, p.osm_value)) && !DROP_KIND.test(p.osm_value) && (!inCa || p.countrycode === "CA"); })
            .map((f) => {
              const p = f.properties, e = p.extent, ll = f.geometry.coordinates, kd = kindOf(stop(p.osm_key, p.osm_value) || p.osm_value, p.type, p.osm_key);
              const where = [[p.city, p.district, p.county].find((x) => x && x !== p.name), p.state].filter(Boolean).slice(-2);
              return { name: p.name, sub: [kd[0], ...where].join(" · "), kind: kd[0], ic: kd[1], lat: ll[1], lon: ll[0], bb: e && e.length === 4 ? [e[3], e[1], e[0], e[2]] : null, ca: p.countrycode === "CA", live: true };
            })
            .filter((x) => { if (kept.some((y) => y.name === x.name && Math.abs(y.lat - x.lat) + Math.abs(y.lon - x.lon) < 0.5)) return false; kept.push(x); return true; });
          liveCache.set(q, out.slice(0, 6));
          then();
        })
        .catch(() => { liveCache.set(q, []); then(); setTimeout(() => liveCache.delete(q), 30000); });   // no signal: the local suggestions stay
    }, 450);
    return [];
  }
  // The same place once: a town from the list and Photon's town, or a resort and Photon's ski area.
  const samePlace = (a, b) => norm(a.name) === norm(b.name) && Math.abs(a.lat - b.lat) + Math.abs(a.lon - b.lon) < 0.3;
  const addNew = (list, more, n) => { for (const x of more) { if (list.length >= n) break; if (!list.some((y) => samePlace(x, y))) list.push(x); } return list; };

  const hitHtml = (p, i) => `<li><button type="button" data-i="${i}"><span class="ps-ic" aria-hidden="true">${esc(p.ic || "📍")}</span><span class="ps-tx"><b>${esc(p.name)}</b><small>${esc(p.sub || "")}</small></span></button></li>`;

  // ---------- recent searches ----------
  // The places picked last, newest first, when a box is tapped while empty, as Mountain biking's trail box does (alex
  // 2026-12-25, "All four"). Kept on this device only. A place shows in every sport; something only one sport can open
  // (a hike, a ski route) shows in that sport's box.
  const PAST = "tf:recentPlaces", PAST_MAX = 12, PAST_SHOW = 5;
  const sportNow = () => (/\bsport-(?!alt\b)(\w+)/.exec(document.body.className) || [])[1] || "mtb";
  const readPast = () => { try { const l = JSON.parse(localStorage.getItem(PAST) || "[]"); return Array.isArray(l) ? l.filter((p) => p && p.name && isFinite(p.lat) && isFinite(p.lon)) : []; } catch { return []; } };
  const writePast = (l) => { try { localStorage.setItem(PAST, JSON.stringify(l)); } catch {} };
  const recent = () => readPast().filter((p) => !p.sport || p.sport === sportNow()).slice(0, PAST_SHOW);
  // own: what the sport's box needs to open it again ({ hike: id }, { find: name }).
  function remember(p, own) {
    if (!p || !p.name || !isFinite(p.lat) || !isFinite(p.lon) || p.lat == null || p.lon == null) return;
    // How far away it was then is left out: it's from another spot now.
    const sub = String(p.sub || "").split(" · ").filter((x) => !/\d.*\b(km|mi|m)\b|^(nearby|in view)$/.test(x)).join(" · ");
    const r = { name: p.name, sub, ic: p.ic || "", lat: +(+p.lat).toFixed(5), lon: +(+p.lon).toFixed(5) };
    for (const k of ["bb", "zoom", "km", "ca", "gps"]) if (p[k] != null) r[k] = p[k];
    if (own) Object.assign(r, own, { sport: sportNow() });
    writePast([r, ...readPast().filter((x) => !(x.name === r.name && Math.abs(x.lat - r.lat) + Math.abs(x.lon - r.lon) < 0.02))].slice(0, PAST_MAX));
  }
  const pastHtml = (l) => (l.length ? `<li class="ps-past"><span>Recent searches</span><button type="button" data-forget>Clear</button></li>${l.map(hitHtml).join("")}` : "");
  // Forgets what this sport's list shows, not another sport's own.
  const forget = () => writePast(readPast().filter((p) => p.sport && p.sport !== sportNow()));

  // The place in a list named exactly what's typed (accents, case and dashes aside), a Canadian one first.
  const sameName = (list, q) => { const n = norm(q); const all = (list || []).filter((x) => x && x.name && norm(x.name) === n); return all.find((x) => x.ca !== false) || all[0] || null; };

  // ---------- a search box ----------
  // box({ placeholder, label, local(q) -> places shown while typing, onPick(place) (default: go there) })
  function box(o = {}) {
    const el = document.createElement("form");
    el.className = "ps-box";
    el.setAttribute("role", "search");
    el.innerHTML = `<div class="ps-row"><input type="search" class="ps-in" placeholder="${esc(o.placeholder || "Go to a town, mountain, lake or region")}" aria-label="${esc(o.label || o.placeholder || "Search a place")}" autocomplete="off" spellcheck="false" enterkeyhint="search"><button type="submit" class="ps-go">${esc(o.button || "Search")}</button></div>
      <p class="ps-msg" role="status"></p><ul class="ps-hits"></ul>`;
    const input = el.querySelector("input"), msg = el.querySelector(".ps-msg"), ul = el.querySelector("ul");
    let rows = [];
    // What was last sent with Enter or Go. The suggestions asked for while typing can come back after that, and they
    // used to redraw the list over the search's answer, back to "Not in the list? Press Go" (alex 2026-11-18,
    // recording: typed "pemberton", pressed Enter and Go, and it looked like nothing happened).
    let sent = "";
    const show = (list, note) => {
      rows = list;
      ul.innerHTML = list.map(hitHtml).join("");
      msg.textContent = note || "";
    };
    let past = false;   // the list shows the recent searches
    const showPast = () => { if (input.value.trim()) return; const l = recent(); if (!l.length && !past) return; past = l.length > 0; rows = l; ul.innerHTML = pastHtml(l); msg.textContent = ""; };
    const hidePast = () => { if (past) { past = false; show([]); } };
    input.addEventListener("focus", showPast);
    input.addEventListener("click", showPast);   // tapped again while it still has the cursor
    // Another tap anywhere else puts them away (not on leaving the box: that comes before the tap on one of them).
    document.addEventListener("pointerdown", (e) => { if (past && !el.contains(e.target)) hidePast(); }, true);
    el.addEventListener("focusout", (e) => { if (past && e.relatedTarget && !el.contains(e.relatedTarget)) hidePast(); });
    const pick = (p) => {
      logUse("pick", past ? "Recent place" : "Place");
      past = false;
      remember(p, p.hike ? { hike: p.hike } : null);
      input.value = ""; input.blur(); show([]);
      if (o.onPick) o.onPick(p); else go(p);
    };
    ul.addEventListener("click", (e) => { if (e.target.closest("[data-forget]")) { forget(); showPast(); input.focus(); return; } const b = e.target.closest("button[data-i]"); if (b) pick(rows[+b.dataset.i]); });
    const typed = () => {
      const q = input.value.trim();
      past = false;
      if (!q) { show([]); showPast(); return; }
      const loc = q.length >= 2 && o.local ? (o.local(q) || []).slice(0, 5) : [];
      const all = [...loc, ...townHits(q, 5 - Math.min(loc.length, 3))].slice(0, 5);
      addNew(all, live(q, () => { if (input.value.trim() === q && sent !== q) typed(); }), 7);
      // What's typed counts as a search too (the usage page), not only Go: most people tap a place from this list.
      // Sent once the typing stops (usage.js), with how many places showed by then.
      if (q.length >= 2) logUse("search", "Place:" + q, all.length);
      show(all, q.length >= 2 ? (all.length ? "Not in the list? Press Go to search every place." : q.length >= 3 && !parseGps(q) && !(window.tfCare && window.tfCare(q)) && !Array.isArray(liveCache.get(norm(q))) ? "Looking…" : "Keep typing, or press Go to search every place.") : "");
    };
    input.addEventListener("input", () => { sent = ""; typed(); if (!towns) loadTowns(() => { if ((document.activeElement === input || input.value.trim()) && sent !== input.value.trim()) typed(); }); });
    el.addEventListener("submit", async (e) => {
      e.preventDefault();
      const q = input.value.trim();
      if (!q) return;
      if (window.tfCare && window.tfCare(q) && window.tfAsk) { show([]); input.blur(); window.tfAsk.open(q); return; }   // the 9-8-8 card (ask.js), in any place box
      sent = q;
      // Enter or Go with the place already in the list by that very name: go there now, no second search.
      const shown = sameName(rows, q);
      if (shown) { pick(shown); return; }
      const loc = o.local ? o.local(q) || [] : [];
      msg.textContent = `Finding ${q}…`;
      try {
        const found = await search(q);
        if (input.value.trim() !== q) return;
        const all = [...loc.slice(0, 3), ...found];
        logUse("search", "Place:" + q, all.length);
        // A sport's own search box: several words that aren't a place are a question for Ask (one box for everything).
        if (!all.length && !o.onPick && window.tfAsk && !document.body.classList.contains("sport-hike") && q.split(/\s+/).length >= 3) { show([]); input.blur(); window.tfAsk.open(q); return; }
        if (!all.length) { show([], `Couldn't find “${q}”. Try a town or mountain name.`); return; }
        // The place by the very name typed goes straight there, as a tap on it would (alex 2026-11-18: typed
        // "squamish", pressed Enter and got a list to tap instead of the map going there). Canada first.
        const same = sameName(all, q);
        if (same) { pick(same); return; }
        if (all.length === 1) { pick(all[0]); return; }
        input.blur();   // the phone keyboard out of the way of the list
        show(all, "Tap the one you mean.");
      } catch { show(loc.slice(0, 5), "Couldn't reach the place search. Check your signal, or move the map yourself."); }
    });
    el.tfInput = input;
    return el;
  }

  // towns(q, n, then): the Canadian towns and places named q while typing (Skiing's find box); then() runs once the
  // list has loaded, the first time.
  const townsNamed = (q, n, then) => { if (!towns) loadTowns(then); return townHits(q, n); };
  window.tfPlaceSearch = { search, go, clearPin, sameName, box, parseGps, hitHtml, towns: townsNamed, live, addNew, slips, norm, recent, remember, forget, pastHtml };
})();
