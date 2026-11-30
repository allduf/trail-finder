// Language: English or French (alex, 2026-10-30: French for Quebec users). A phone set to French opens in French; the
// More page's Language switch overrides it (tf:lang). The French words (i18n-fr.js) load only for French, before the
// page's text is parsed, and translate the page as it's built and every time a script adds or changes text, so the
// other scripts keep writing English and need no change.
// One page reload at a time (window.tfReload, used by account.js, friends.js, native.js and here). A second reload while
// the first is loading cancels it, and the iPhone and Android apps then showed their "No connection" page for a
// second (alex's sign-in recording, 2026-11-21: sign-in reloads for the account's settings and the friend check).
// A reload that never finished (cancelled) lets the next one through after 10 s.
window.tfReload = window.tfReload || function () {
  if (window.tfReloading) return;
  window.tfReloading = true; setTimeout(function () { window.tfReloading = false; }, 10000);
  location.reload();
};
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
    // Switching reloads the page: every script's text comes back in the new language at once.
    set: function (l) { try { localStorage.setItem(KEY, l); } catch (e) {} if (l !== lang) window.tfReload(); },
    t: function (s) { return s; },   // i18n-fr.js replaces it: a script's own text in the user's language
  };
  if (lang !== "fr") return;
  document.documentElement.lang = "fr-CA";
  // Its own tag from the page's list (scripts/stamp.mjs, since 2026-11-30), else this script's number.
  var t = window.tfVer && window.tfVer["i18n-fr.js"], v = t ? ["?v=" + t] : ((document.currentScript && document.currentScript.src) || "").match(/\?v=\d+/);
  document.write('<script src="i18n-fr.js' + (v ? v[0] : "") + '"><\/script>');
})();
