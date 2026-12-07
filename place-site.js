// Website links on spot cards (alex 2026-12-07: "All the places that have fees add the link to their website").
// One place for every sport and device: Hiking's places (hike.js), MTB's trailheads and parking (index.html), Moto's
// camps (moto.js), Skiing's huts and parking (winter.js) and bike parks (bikeparks.js) all ask here, so the website,
// the iPhone app and the Android app (and native 3D, whose pins open the same cards) show the same link.
//
// The link, in order:
//  1. The place's own website as mapped on OpenStreetMap (website, contact:website, url).
//  2. For a place with a fee and none mapped: a site checked by hand, by OpenStreetMap id (data/place-sites.json).
//  3. For a place with a fee and none of the above: the operator's official site, when OpenStreetMap names an operator
//     on the list below (BC Parks, Parks Canada, a parking company...). Shown as "Operator's website".
// Only official sites (the operator's own), never a booking or review site. The link is where fees and booking may be
// found: the card never states a price or availability of its own.
// tfPlaceSite.find(id, tags, kind) gives { u, own, operator } or null at once; tfPlaceSite.load() loads the hand list
// (small, once) and calls back so a card can add a link it didn't have.
(function () {
  "use strict";
  // A link we can open: http(s) only, a bare "example.com" gets https://, anything else (mail, phone, text) is left out.
  function url(v) {
    var s = String(v || "").split(";")[0].trim();
    if (/^https?:\/\/[^\s"<>]+$/i.test(s)) return s;
    if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(\/[^\s"<>]*)?$/i.test(s)) return "https://" + s;
    return "";
  }
  var fee = function (t) { return !!t && (t.fee === "yes" || !!t.charge); };
  // Operators' official sites (checked 2026-12-07). `park` is a better page for a parking lot of theirs.
  var OPS = [
    [/^(bc parks|bc provincial parks|british columbia parks)\b/, "https://bcparks.ca/"],
    [/^(parks canada|parcs canada)\b/, "https://parks.canada.ca/"],
    [/^alberta parks\b/, "https://www.albertaparks.ca/"],
    [/^ontario parks\b/, "https://www.ontarioparks.ca/"],
    [/^s[eé]paq\b/, "https://www.sepaq.com/"],
    [/^(recreation sites and trails bc|rec sites and trails bc|recreation sites & trails bc)\b/, "https://www.sitesandtrailsbc.ca/"],
    [/^metro vancouver\b/, "https://metrovancouver.org/services/regional-parks"],
    [/^resort municipality of whistler\b/, "https://www.whistler.ca/", "https://www.whistler.ca/transportation/parking/"],
    [/^cultus lake park\b/, "https://www.cultuslake.bc.ca/"],
    [/^(the )?village of lions bay\b/, "https://www.lionsbay.ca/"],
    [/^city of maple ridge\b/, "https://www.mapleridge.ca/"],
    [/^city of port moody\b/, "https://www.portmoody.ca/"],
    [/^village of harrison hot springs\b/, "https://www.harrisonhotsprings.ca/"],
    [/^(town|city) of banff\b/, "https://www.banff.ca/"],
    [/^city of vancouver\b/, "https://vancouver.ca/"],
    [/^(alpine club of canada|acc)$/, "https://alpineclubofcanada.ca/"],
    [/^(bcmc|bc mountaineering club|british columbia mountaineering club)$/, "https://bcmc.ca/huts"],
    [/^whitecap alpine\b/, "https://whitecapalpine.ca/"],
    [/^tyax adventures\b/, "https://www.tyaxadventures.com/"],
    [/^black ?tusk snowmobile club\b/, "https://btsc.ca/"],
    [/^impark\b/, "https://www.impark.com/"],
    [/^(park )?indigo\b/, "https://ca.parkindigo.com/"],
    [/^calgary parking\b/, "https://www.calgaryparking.com/"],
    [/^easypark\b/, "https://www.easypark.ca/"],
    [/^diamond parking\b/, "https://www.diamondparking.com/"],
    [/^vibe parking\b/, "https://vibeparking.com/"],
    [/^ubc parking\b/, "https://parking.ubc.ca/"],
    [/^translink\b/, "https://www.translink.ca/"],
  ];
  function opSite(t, kind) {
    var op = String((t && t.operator) || "").trim().toLowerCase();
    if (!op) return "";
    for (var i = 0; i < OPS.length; i++) if (OPS[i][0].test(op)) return (kind === "park" && OPS[i][2]) || OPS[i][1];
    return "";
  }
  var hand = null, loading = null;
  function load() {
    if (!loading) loading = fetch("data/place-sites.json" + (window.tfVer ? "?v=" + window.tfVer : ""))
      .then(function (r) { if (!r.ok) throw new Error("place-sites " + r.status); return r.json(); })
      .then(function (j) { hand = (j && j.places) || {}; return hand; })
      // A failed load (no signal at that moment) is not kept: the next card asks again.
      .catch(function () { loading = null; return {}; });
    return loading;
  }
  var ownUrl = function (t) { return !!t && !!(url(t.website) || url(t["contact:website"]) || url(t.url)); };
  // id: OpenStreetMap id as "n123", "w123" or "r123" (decimal); tags: the place's tags; kind: "park" for parking.
  function find(id, t, kind) {
    t = t || {};
    var own = url(t.website) || url(t["contact:website"]) || url(t.url);
    if (own) return { u: own, own: true };
    if (!fee(t)) return null;
    var h = hand && id && hand[id];
    if (h && url(h.u)) return { u: url(h.u), own: true };
    var op = opSite(t, kind);
    return op ? { u: op, operator: true } : null;
  }
  var label = function (f) { return f && f.operator ? "Operator's website" : "Website"; };
  // Does this place still want the hand list? (a fee, no website of its own, list not in yet). An operator's site found
  // meanwhile still waits: a hand-checked page for the place wins over it.
  var waits = function (id, t) { return !hand && !!id && fee(t) && !ownUrl(t); };
  window.tfPlaceSite = { find: find, load: load, url: url, label: label, waits: waits, opSite: opSite, OPS: OPS };
  // The list is small: load it when the page is idle, so a card almost always has it at once.
  var idle = window.requestIdleCallback || function (f) { return setTimeout(f, 3000); };
  if (typeof fetch === "function") idle(function () { load(); });
})();
