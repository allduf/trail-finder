  // ---- the translator (from scripts/i18n/engine.js) ----
  var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, CODE: 1, PRE: 1, NOSCRIPT: 1 };
  var ATTRS = ["placeholder", "title", "aria-label"];
  // A text is looked up whole, then without what's around its words: icons and arrows in front ("🚵 Ride", "← Back"),
  // punctuation after ("Avalanche:"), so one entry covers every way the app shows it.
  var EDGE = /^([^A-Za-z0-9]*?)([A-Za-z0-9][\s\S]*?)([\s.:;,…!?)›→]*)$/;
  // A word with two meanings ("Clear": a button that clears, or a clear sky) takes its French from where it sits
  // (rules.js AMB: [selector, French], the first that fits; "" fits any place on the page). A script's own T("…")
  // has no place, so it gets the general list's word.
  function look(k, el) {
    var a = el && Object.prototype.hasOwnProperty.call(AMB, k) && AMB[k];
    if (a) for (var j = 0; j < a.length; j++) if (!a[j][0] || (el.closest && el.closest(a[j][0]))) return a[j][1];
    var f = D[k];
    if (f !== undefined) return f;
    // Each text goes through the rules once: the answer is kept (round 5 B1, 2026-12-18: French opened 0.8-1.6 s
    // slower than English, 7,400 look-ups of 1,700 texts each trying all ~900 rules).
    var c = LC.get(k);
    if (c !== undefined) return c;
    c = null;
    // The last rule (turns, rules.js) gives the text back as it was when it isn't a turn: then nothing was found.
    var ids = byFirst(k.charAt(0));
    for (var x = 0; x < ids.length; x++) { var i = ids[x]; if (R[i][0].test(k)) { var r = k.replace(R[i][0], R[i][1]); c = i === R.length - 1 && r === k ? null : r; break; } }
    if (LC.size > 5000) LC.clear();
    LC.set(k, c);
    return c;
  }
  var LC = new Map();
  // The rules a text can match, from its first character: most rules start with a word ("^Loading ", "^(\\d+) km"), so
  // a text starting with "B" never tries the ~1,000 that start with something else. Same order as R, so the first rule
  // that fits is still the one used; a rule whose first character can't be read here is tried for every text.
  var FIRST = null, ANY = [];
  function firstOf(re) {
    var s = re.source, i = 1, d = 0, cls = false, j;
    if (s.charAt(0) !== "^") return null;
    for (j = 1; j < s.length; j++) {   // "a|b" at the top: either side can start the text
      var q = s.charAt(j);
      if (q === "\\") { j++; continue; }
      if (cls) { if (q === "]") cls = false; continue; }
      if (q === "[") cls = true; else if (q === "(") d++; else if (q === ")") d--; else if (q === "|" && d === 0) return null;
    }
    while (s.charAt(i) === "(") {   // into a group, when it can't be skipped and has no "|" of its own
      if (/^\(\?[=!<]/.test(s.slice(i, i + 3))) return null;
      for (j = i + 1, d = 1, cls = false; j < s.length && d; j++) {
        var c = s.charAt(j);
        if (c === "\\") { j++; continue; }
        if (cls) { if (c === "]") cls = false; continue; }
        if (c === "[") cls = true; else if (c === "(") d++; else if (c === ")") d--; else if (c === "|" && d === 1) return null;
      }
      if (/[?*{]/.test(s.charAt(j))) return null;
      i += s.slice(i, i + 3) === "(?:" ? 3 : 1;
    }
    var a = s.charAt(i), n = 1, set;
    if (a === "\\") { var e = s.charAt(i + 1); n = 2; set = e === "d" ? "0123456789" : /[^A-Za-z0-9]/.test(e) ? e : null; }
    else set = a && !/[\\^$.*+?()[\]{}|]/.test(a) ? a : null;
    if (!set || /[?*{]/.test(s.charAt(i + n))) return null;
    return re.flags.indexOf("i") >= 0 ? set.toLowerCase() + set.toUpperCase() : set;
  }
  function byFirst(ch) {
    if (!FIRST) {
      FIRST = new Map();
      var by = [];
      for (var i = 0; i < R.length; i++) by.push(firstOf(R[i][0]));
      for (i = 0; i < R.length; i++) if (by[i]) for (var j = 0; j < by[i].length; j++) FIRST.set(by[i].charAt(j), []);
      for (i = 0; i < R.length; i++) {
        if (!by[i]) { ANY.push(i); FIRST.forEach(function (l) { l.push(i); }); }
        else FIRST.forEach(function (l, c) { if (by[i].indexOf(c) >= 0) l.push(i); });
      }
    }
    return FIRST.get(ch) || ANY;
  }
  // French this translator wrote: the watcher below sees each change it makes and would look the French up again.
  var OUT = new Set();
  function wrote(f) { if (OUT.size > 20000) OUT.clear(); OUT.add(f); return f; }
  // Skipped only on the page (never in tfLang.t or a rule's pieces), and not when that French is also an English text
  // of the word list ("Roads" gives "Routes", itself English for "Itinéraires": as before).
  function mine(v) { return OUT.has(v) && D[v.replace(/\s+/g, " ").trim()] === undefined; }
  function tr(s, el) {
    if (!s || s.length > 600) return null;
    var k = s.replace(/\s+/g, " ").trim();
    if (!k || !/[A-Za-z]/.test(k)) return null;
    var f = look(k, el);
    if (f == null && k.indexOf(" · ") > 0) {
      // Facts joined with " · " ("1 in all · 60 cm or more · Angling only"): each piece on its own.
      var ps = k.split(" · "), hit = false;
      for (var i = 0; i < ps.length; i++) { var g = tr(ps[i], el); if (g != null) { ps[i] = g.trim(); hit = true; } }
      if (hit) f = ps.join(" · ");
    }
    if (f == null && k.indexOf(", ") > 0 && /^[a-z]/.test(k)) {
      // A list of short words ("pressure falling, light chop, new moon"): only when every piece is in the word list.
      var qs = k.split(", "), all = true;
      for (var j = 0; j < qs.length && all; j++) { var h = D[qs[j]]; if (h === undefined) all = false; else qs[j] = h; }
      if (all) f = qs.join(", ");
    }
    var m = f == null && EDGE.exec(k);
    if (m && (m[1] || m[3])) {
      f = look(m[2], el);
      if (f == null && m[3]) { f = look(m[2] + m[3].trim(), el); if (f != null) m[3] = ""; }
      if (f != null) {
        // French puts a space before a colon (OQLF): "Neige au sol en ce moment : 0 cm" (ADV review pass 2, 2026-12-10)
        if (m[3].charAt(0) === ":" && !/\s$/.test(f)) m[3] = "\u00a0" + m[3];
        // A rule's French may already end the sentence: no ".." (French check 2026-12-11).
        f = m[1] + f + (/[.…]$/.test(f) && m[3].charAt(0) === "." ? m[3].slice(1) : m[3]);
      }
    }
    // French decimals: "2,7 km", never "2.7 km" (ADV review pass 2, 2026-12-10). Also a text with no French of its own.
    // On the app's own translated text only, and on a text that is just a number and its unit ("1.1 km" in a turn list):
    // never on a name or a note someone wrote.
    var dec = function (x) { return x.replace(/(\d)\.(\d+)(?=\s?(?:km|cm|mm|m|h|%|°[CF]?|mi|ft|in|mph)(?![a-zA-Z]))/g, "$1,$2")
      // Feet and inches are "pi" and "po", with a space for thousands: "3 415 pi" (French pass 2026-12-26). "in" only where
      // no English word follows it.
      .replace(/(\d),(\d{3})(?=[\s\u00a0](?:ft|mi)(?![a-zA-Z]))/g, "$1\u00a0$2").replace(/(\d)([\s\u00a0])ft(?![a-zA-Z])/g, "$1$2pi")
      .replace(/(\d)([\s\u00a0])in(?=$|[).,;:/]|\s(?:·|\(|de |d'|à |au |en |et |ou |sur ))/g, "$1$2po"); };
    if (f != null) f = dec(f);
    else if (/^[~≈−-]?\d+\.\d+\s?(?:km|cm|mm|m|h|%|°[CF]?)$/.test(k) || /^[~≈−+↑↓-]?\s?\d[\d,.]*\s(?:ft|in|mi)$/.test(k)) f = dec(k);
    // A space before a colon at the end, whichever way the French was found (OQLF)
    if (f != null && /[^\s:]:$/.test(f)) f = f.slice(0, -1) + "\u00a0:";
    // ... and inside it: "Confiance du prévisionniste : Modéré", "ven. : Non recommandé" (full French check 2026-12-18,
    // Skiing screens). Only before a space, so a clock (9:30) or a link (https://) is left alone.
    if (f != null) f = f.replace(/([^\s\u00a0\u202f:]):(?=\s)/g, "$1\u00a0:");
    if (f == null || f === k) return null;
    // Keep the spaces around it: text pieces sit next to links and bold words.
    var lead = /^\s*/.exec(s)[0], tail = /\s*$/.exec(s)[0];
    return lead + f + tail;
  }
  function keep(el) { return el && el.closest && el.closest('[translate="no"],.notranslate'); }
  function doText(n) {
    var p = n.parentNode;
    if (!p || SKIP[p.nodeName] || p.isContentEditable || mine(n.nodeValue)) return;
    var f = tr(n.nodeValue, p);
    // A colon right after a bold or other tag ("<b>Confiance du prévisionniste</b>: Modéré"): its space too.
    var v = f != null ? f : n.nodeValue;
    if (/^:\s/.test(v) && n.previousSibling && n.previousSibling.nodeType === 1 && !keep(p)) f = "\u00a0" + v;
    if (f != null && f !== n.nodeValue && !keep(p)) n.nodeValue = wrote(f);
  }
  function doAttrs(el) {
    for (var i = 0; i < ATTRS.length; i++) {
      var v = el.getAttribute(ATTRS[i]);
      if (v && !mine(v)) { var f = tr(v); if (f != null && f !== v && !keep(el)) el.setAttribute(ATTRS[i], wrote(f)); }
    }
    // A drop-down's group name (the bell's and Trails page's regions, MTB bug hunt French hand-off 2026-12-18).
    if (el.nodeName === "OPTGROUP") { var lb = el.getAttribute("label"), h = lb && tr(lb); if (h != null && h !== lb && !keep(el)) el.setAttribute("label", wrote(h)); }
    if (el.nodeName === "INPUT" && (el.type === "button" || el.type === "submit") && el.value) { var g = tr(el.value); if (g != null) el.value = wrote(g); }
  }
  function walk(root) {
    if (root.nodeType === 3) return doText(root);
    if (root.nodeType !== 1) return;
    doAttrs(root);   // a text box's hint too (its typed text is left alone)
    if (SKIP[root.nodeName]) return;
    var w = document.createTreeWalker(root, 5 /* elements and text */), n;
    while ((n = w.nextNode())) {
      if (n.nodeType === 3) doText(n);
      else if (n.hasAttribute && (n.hasAttribute("title") || n.hasAttribute("placeholder") || n.hasAttribute("aria-label") || n.nodeName === "INPUT" || n.nodeName === "OPTGROUP")) doAttrs(n);
    }
  }
  var mo = new MutationObserver(function (list) {
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      if (r.type === "childList") for (var j = 0; j < r.addedNodes.length; j++) walk(r.addedNodes[j]);
      else if (r.type === "characterData") doText(r.target);
      else if (r.type === "attributes") doAttrs(r.target);
    }
  });
  mo.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  // The browser tab's title the page starts with (pre-launch check 2026-12-11: My rides kept an English tab title in
  // French): the page's own name before " · Trail Finder" takes its French. A title a script sets later is a new text
  // in the page, which the watcher above already reads.
  function doTitle() {
    var t = document.title, i = t.indexOf(" \u00b7 "), head = i < 0 ? t : t.slice(0, i), f = head ? tr(head) : null;
    if (f != null && f !== head) document.title = f + (i < 0 ? "" : t.slice(i));
  }
  document.addEventListener("DOMContentLoaded", function () { walk(document.body); doTitle(); });
  window.tfLang.t = function (s) { var f = tr(String(s)); return f == null ? s : wrote(f); };
  // Alerts and confirm boxes the scripts open.
  ["alert", "confirm", "prompt"].forEach(function (k) {
    var o = window[k]; if (!o) return;
    window[k] = function (m) { var a = [].slice.call(arguments); a[0] = window.tfLang.t(m); return o.apply(window, a); };
  });
  // Words the style sheets write (the map's Me button, layers' On/Off, the Today cards, ride folders).
  var css = document.createElement("style"), F = 'html[lang="fr-CA"] ';
  css.textContent = "@media (max-width: 760px) { " + F + "body .map-tools #locate::after { content: \"Moi\"; } " +
    F + "body .map-tools #btn3d[aria-pressed=\"true\"]::after { content: \"Carte 2D\"; } " +
    F + "body :is(#skNow, #hnNow, #fsNow, #mtNow, .hub-now, .peek-today):not([hidden])::before { content: \"Aujourd'hui\"; } } " +
    F + ".rfolder[open] > summary .tog::before { content: \"Fermer ▴\"; } " + F + ".rfolder:not([open]) > summary .tog::before { content: \"Ouvrir ▾\"; }";
  (document.head || document.documentElement).appendChild(css);
