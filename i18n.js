// Language: English or French (alex, 2026-10-30: French for Quebec users). A phone set to French opens in French; the
// More page's Language switch overrides it (tf:lang). The French words (i18n-fr.js) load only for French, before the
// page's text is parsed, and translate the page as it's built and every time a script adds or changes text, so the
// other scripts keep writing English and need no change.
// One page reload at a time (window.tfReload, used by account.js, friends.js, native.js and here). A second reload while
// the first is loading cancels it, and the iPhone and Android apps then showed their "No connection" page for a
// second (alex's sign-in recording, 2026-11-21: sign-in reloads for the account's settings and the friend check).
// A reload that never finished (cancelled) lets the next one through after 10 s.
// The "on screen" marks (usage.js, map3d.js) come off here: Safari and the iPhone app send no pagehide when a page that
// hasn't finished loading loads again, so the next page took it for a crash (alex's sign-in, 2026-12-29).
window.tfReload = window.tfReload || function () {
  if (window.tfReloading) return;
  window.tfReloading = true; setTimeout(function () { window.tfReloading = false; }, 10000);
  try { localStorage.removeItem("tf:useAlive"); localStorage.removeItem("tf:3dOpen"); } catch (e) {}
  location.reload();
};
// The account's newer settings that came while the map was in use (account.js, NEXT): put in place now, before the map page
// reads them. One changed on this device since stays: the next sync sorts it out.
if (document.documentElement.dataset.accountReload === "settings") (function () {
  try {
    var n = JSON.parse(localStorage.getItem("tf:settingsNext") || "null"), at = JSON.parse(localStorage.getItem("tf:settingsKeyAt") || "{}") || {};
    if (!n) return;
    Object.keys(n).forEach(function (k) {
      if (localStorage.getItem("tf:" + k) !== n[k].was || (at[k] || 0) > (n[k].at || 0)) return;
      if (n[k].v == null) localStorage.removeItem("tf:" + k); else localStorage.setItem("tf:" + k, n[k].v);
      if (n[k].at) at[k] = n[k].at;
    });
    localStorage.setItem("tf:settingsKeyAt", JSON.stringify(at));
    localStorage.removeItem("tf:settingsNext");
  } catch (e) {}
})();
// One way of writing a time in English, on every phone and computer (phone test 2026-12-25, B4): "12:50 p.m.". Each browser
// has its own ("12:50 PM" on an iPhone, "12:50 pm" on others), so the radar read one way and the cards another.
["toLocaleTimeString", "toLocaleString"].forEach(function (k) {
  var was = Date.prototype[k];
  Date.prototype[k] = function () { return was.apply(this, arguments).replace(/(\d)\s?([ap])m\b/i, function (m, d, a) { return d + " " + a.toLowerCase() + ".m."; }); };
});
// Why something failed, in plain words for the interface (CLAUDE.md: no raw error codes): never a browser's "Failed to
// fetch", an "HTTP 503" or a script's own error. A sentence the app wrote itself is kept. Used as "Couldn't load X (...)".
window.tfErrText = window.tfErrText || function (e) {
  var m = String((e && (e.message || e.error_description)) || e || "");
  if (navigator.onLine === false) return "no signal";
  if (/too many|\b429\b/i.test(m)) return "too many requests just now";
  if (/^(NotAllowedError|SecurityError|DOMException)$/.test((e && e.name) || "") || /permission denied|not allowed by the user agent/i.test(m)) return "something went wrong";
  var code = /\b(?:HTTP|error|status|said)\s*:?\s*([45]\d\d)\b/i.exec(m);   // "HTTP 503", "error 503", "The server said 404"
  if (code && code[1] === "404") return "not found";
  if (code && code[1][0] === "4") return "the server turned the request down";
  if (code) return "no answer from the server";
  if (/HTTP|fetch|load failed|network|abort|timed? ?out/i.test(m)) return "no answer from the server";
  if (!m || /[A-Z][a-z]+Error\b|undefined|null|NaN|JSON|token|is not a function|Cannot read|is not defined|violates|\bpolicy\b/.test(m)) return "something went wrong";
  return m.replace(/[.!?\s]+$/, "");
};
(function () {
  "use strict";
  var KEY = "tf:lang", lang = null;
  try { lang = localStorage.getItem(KEY); } catch (e) {}
  if (lang !== "fr" && lang !== "en") lang = /^fr/i.test((navigator.languages && navigator.languages[0]) || navigator.language || "") ? "fr" : "en";
  window.tfLang = {
    lang: lang,
    // Switching reloads the page: every script's text comes back in the new language at once. The reload isn't a new
    // open (alex's recording 2026-12-18: the "Opened in Skiing" row came back after each switch): switched says so to
    // the open-time extras (winter.js sport row, tips.js), for this one reload.
    set: function (l) { try { localStorage.setItem(KEY, l); if (l !== lang) sessionStorage.setItem("tf:langSwitch", "1"); } catch (e) {} if (l !== lang) window.tfReload(); },
    switched: (function () { try { var s = sessionStorage.getItem("tf:langSwitch") === "1"; sessionStorage.removeItem("tf:langSwitch"); return s; } catch (e) { return false; } })(),
    t: function (s) { return s; },   // i18n-fr.js replaces it: a script's own text in the user's language
  };
  // French descriptions (alex 2026-12-15, "translate them all"): the notes the app wrote from club, park and resort
  // sources (data/trail-info.json, slackcountry, ski areas, heli, ADV routes, huts, webcams, fishing spots) have their
  // French in data/fr/<name>.json, keyed by a short code of the English text (fh below). Not in i18n-fr.js: they load
  // only in French, and only with the data file that needs them. A script hands its data file's JSON over as it loads:
  //   window.tfFrDesc ? window.tfFrDesc("slackcountry", promiseOfJson) : promiseOfJson
  // and gets the same JSON back, with each English text that has a French one swapped for it. In English it's the
  // promise itself. The French file loads beside the data file; if it's still on its way 1 s after the data, the data
  // goes on in English (2-second rule), and the French is swapped into it when it comes, for the next card. Riders' reports, park notices and
  // names are never in these files. scripts/fr-desc.mjs builds and checks them (a new description with no French fails).
  var FR_DESC = {
    "trail-info": "data/fr/trail-info.json?v=__V__", "trail-info-hikes": "data/fr/trail-info-hikes.json?v=__V__",
    "slackcountry": "data/fr/slackcountry.json?v=__V__", "ski-areas": "data/fr/ski-areas.json?v=__V__",
    "helicat": "data/fr/helicat.json?v=__V__", "moto-routes": "data/fr/moto-routes.json?v=__V__",
    "huts": "data/fr/huts.json?v=__V__", "webcams": "data/fr/webcams.json?v=__V__", "fishing-hidden": "data/fr/fishing-hidden.json?v=__V__",
    "rogers-pass": "data/fr/rogers-pass.json?v=__V__", "ski-hand": "data/fr/ski-hand.json?v=__V__", "access-lifts": "data/fr/access-lifts.json?v=__V__",
  }, frDescP = {};
  // FNV-1a, 32 bits, base 36: the same code in scripts/fr-desc.mjs.
  var fh = function (s) { var h = 0x811c9dc5; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); };
  var frDescLoad = function (n) {
    return frDescP[n] || (frDescP[n] = fetch(FR_DESC[n]).then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (j) { return (j && j.t) || null; }).catch(function () { delete frDescP[n]; return null; }));
  };
  // Every text in the data that could have a French one: [the object it sits in, its key, the English].
  var frDescTexts = function (o, out) {
    for (var k in o) {
      if (!Object.prototype.hasOwnProperty.call(o, k)) continue;
      var v = o[k];
      if (typeof v === "string") { if (v.length > 11 && v.indexOf(" ") > 0) out.push([o, k, v]); }
      else if (v && typeof v === "object") frDescTexts(v, out);
    }
    return out;
  };
  var frDescSwap = function (texts, t) {
    texts.forEach(function (x) { var f = t[fh(x[2])]; if (f && x[0][x[1]] === x[2]) x[0][x[1]] = f; });
  };
  window.tfFrDesc = function (name, p) {
    if (lang !== "fr" || !FR_DESC[name] || typeof fetch !== "function") return p;
    var fr = frDescLoad(name);
    return Promise.resolve(p).then(function (j) {
      if (!j || typeof j !== "object") return j;
      return Promise.race([fr, new Promise(function (ok) { setTimeout(ok, 1000, null); })]).then(function (t) {
        // The texts are listed before the script gets its data: scripts hang map lines and links back to the parent on
        // it, and looking through it again once the French came late never ended (Skiing, 2026-12-29).
        var texts = frDescTexts(j, []);
        if (t) frDescSwap(texts, t);
        // Late French still goes into the same data (the scripts keep it), so the next card reads it.
        else fr.then(function (late) { if (late) frDescSwap(texts, late); });
        return j;
      });
    });
  };
  if (lang !== "fr") return;
  document.documentElement.lang = "fr-CA";
  // Its own tag from the page's list (scripts/stamp.mjs, since 2026-11-30), else this script's number.
  var t = window.tfVer && window.tfVer["i18n-fr.js"], v = t ? ["?v=" + t] : ((document.currentScript && document.currentScript.src) || "").match(/\?v=\d+/);
  document.write('<script src="i18n-fr.js' + (v ? v[0] : "") + '"><\/script>');
})();
