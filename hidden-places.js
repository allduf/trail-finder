// Places taken off the app by hand (alex 2026-11-11, Tom's Hut: "take that hut off pls"). A place listed here never
// shows, whatever brings it in: OpenStreetMap (the nightly and weekly data files, the live Overpass asks), the hand-kept
// data/huts.json, or a place search. Skiing's huts (winter.js, so also the 3D pins, Ask, the cabin trip planner and
// Skiing's search), Hiking's places (hike.js), Moto's stops (moto.js) and the place search (place-search.js) ask
// tfHiddenPlace(); the build scripts (build-winter, build-hike, build-canada-hike, build-moto) drop them too.
// A place matches by its OpenStreetMap id ("w1461438500", "way/1461438500") or by its name within `km` of the spot.
// friends: true = hidden from the public only (alex 2026-11-11: "all the huts that i told you to take off the map make
// it so me and my friends can see it"): alex and their friends (localStorage "tf-friend", friends.js) still see it, the
// same way as the unofficial trails. The build scripts (Node) keep friends-only places in the data files for them.
(function (root) {
  "use strict";
  var LIST = [
    { name: "Tom's Hut", osm: "w1461438500", lat: 50.33838, lon: -122.37604, km: 3, friends: true, why: "alex 2026-11-11: take it off (then: keep it for me and my friends)" },
  ];
  var key = function (s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, ""); };
  var osmKey = function (id) {
    var s = String(id == null ? "" : id).toLowerCase(), m = s.match(/^(node|way|relation)[/:]?(\d+)$/);
    return m ? m[1][0] + m[2] : s;
  };
  LIST.forEach(function (h) { h.k = key(h.name); });
  // alex and their friends (same flag as index.html's FRIEND). Read each time: friends.js sets it after sign-in.
  // In Node (the build scripts) friends-only places count as seen, so they stay in the data files; only the app hides them.
  var friend = function () {
    if (typeof window === "undefined") return true;
    try { return window.localStorage.getItem("tf-friend") === "1"; } catch (e) { return false; }
  };
  // p: { id, name | n, lat, lon } (or ll: [lat, lon]).
  function hidden(p) {
    if (!p) return false;
    var id = osmKey(p.id != null ? p.id : p.osm), k = key(p.name != null ? p.name : p.n);
    var lat = p.lat != null ? +p.lat : p.ll ? +p.ll[0] : NaN, lon = p.lon != null ? +p.lon : p.ll ? +p.ll[1] : NaN;
    for (var i = 0; i < LIST.length; i++) {
      var h = LIST[i];
      if (h.friends && friend()) continue;
      if (id && id === h.osm) return true;
      if (k && k === h.k && isFinite(lat) && isFinite(lon)) {
        var km = Math.hypot((lat - h.lat) * 110.54, (lon - h.lon) * 111.32 * Math.cos((lat * Math.PI) / 180));
        if (km <= h.km) return true;
      }
    }
    return false;
  }
  hidden.list = LIST;
  // Huts closed for a time (data/huts.json "hut:shut": why; ":from"/":to" MM-DD every year, or ":until" a date; ":src" its
  // page): on those days they are the huts "listed as closed" that Skiing and Hiking already lead with, with no booking and
  // no trip there (rule 13; Skiing bug hunt 2027-01-01, F8: the R.C. Hind Hut, closed until July 2027, read "Must be booked").
  hidden.shutHuts = function (huts) {
    var d = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Edmonton" }), md = d.slice(5);
    (huts || []).forEach(function (h) {
      var t = h && h.tags, why = t && t["hut:shut"];
      if (!why) return;
      var from = t["hut:shut:from"], to = t["hut:shut:to"], until = t["hut:shut:until"], src = t["hut:shut:src"];
      ["", ":from", ":to", ":until", ":src"].forEach(function (k) { delete t["hut:shut" + k]; });
      if (until ? d >= until : from && to && !(from <= to ? md >= from && md <= to : md >= from || md <= to)) return;
      // (a trip planned for after that can still sleep there: hike-trip.js)
      var open = until || "";
      if (!open) { var y = +d.slice(0, 4) + (md > to ? 1 : 0), n = new Date(Date.UTC(y, +to.slice(0, 2) - 1, +to.slice(3) + 1)); open = n.toISOString().slice(0, 10); t["hut:shuts"] = (+open.slice(0, 4) + (from < open.slice(5) ? 1 : 0)) + "-" + from; }
      t["hut:reopens"] = open;
      t["hut:closed"] = "yes"; t["winter:closure"] = why;
      if (src) h.src = src;
    });
    return huts;
  };
  if (typeof module !== "undefined" && module.exports) module.exports = hidden;
  else root.tfHiddenPlace = hidden;
})(typeof window !== "undefined" ? window : globalThis);
