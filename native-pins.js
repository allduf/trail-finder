// The map's tap pins in native 3D (iPhone app only, alex only for now; native 3D parity step 2, alex 2026-11-20): the
// webcams, huts, parking, your saved spots, the searched place, tour starts, trailheads and every other pin the flat map
// shows with something behind a tap, sent to the native 3D screen (ios-app/.../NativePins.swift) with the trails.
// Each pin goes as a point with its name, what it is, a picture kind and its colour. Tapping one there shows the usual
// card; its Details comes back here and opens the pin's own card, the one a tap on the flat map opens (the live
// webcam, the hut's facts, the parking's card...), so every pin works as it does on the web without a second copy of
// its card. Nothing to do on the website (native-map.js makes tfNative only inside the phone apps); an Android build
// without native pins yet ignores them, and its 3D button keeps opening the web 3D map (native-map.js drawsAll).
(() => {
  "use strict";
  const N = window.tfNative, map = window.tfLeaflet, L = window.L;
  if (!N || !N.addLayer || !N.send || !map || !L) return;
  const t = (s) => (window.tfLang && window.tfLang.t ? window.tfLang.t(s) : s);
  // A pin's title in French (MTB bug hunt E6, 2026-12-18): the whole title when it reads as words ("Locked gate": it has a
  // word in small letters), else only its kind before a colon ("Trailhead: Lost Lake"). A place's own name ("Link",
  // "Sunrise") is never translated. Kept per title: a move asks again for every pin on screen.
  const titleFr = (() => {
    const seen = new Map();
    return (name) => {
      if (!window.tfLang || window.tfLang.lang !== "fr") return name;
      let fr = seen.get(name);
      if (fr != null) return fr;
      const m = /^([^:]{2,40}): (.+)$/.exec(name), k2 = m && t(m[1]);
      // A point the app named itself with its day ("Truck, Dec 25", ski-points.js): the page reads "Camion, 25 déc." and
      // the native card kept the English (Hunting bug hunt pass 4, 2026-12-25).
      fr = m ? (k2 !== m[1] ? `${k2}\u00a0: ${m[2]}` : name) : / [a-z]/.test(name) || /, [A-Z][a-z]{2} \d{1,2}$/.test(name) ? t(name) : name;
      if (seen.size > 2000) seen.clear();
      seen.set(name, fr);
      return fr;
    };
  })();

  // Which pin is what, from its picture's class (the first that matches), with what the card says it is, how much it
  // matters when pins would overlap (map3d.js PIN_RANK) and its colour when the picture names none.
  const KINDS = [
    { re: /\bps-pin\b/, k: "search", s: "Searched place", r: 99, c: "#e0262b" },
    { re: /\bsp-pin\b/, k: "saved", s: "Saved spot", r: 90, c: null },   // its sport's colour (ski-points.js), below
    { re: /\bsk-hutpin\b/, k: "hut", s: "Hut or cabin", r: 60, c: "#7a2e10" },
    { re: /\bsk-pin park\b/, k: "park", s: "Parking", r: 30, c: "#1f5fe0" },
    { re: /\bwc-pin bc\b/, k: "cam", s: "Webcam", r: 20, c: "#0b7285" },
    { re: /\bwc-pin road\b/, k: "cam", s: "Highway camera", r: 20, c: "#5c677d" },
    { re: /\bwc-pin\b/, k: "cam", s: "Webcam", r: 20, c: "#1c1c1e" },
    { re: /\bsk-pin tour\b|\bsk-pin\b[^>]*>\s*⛷/, k: "ski", s: "", r: 40, c: "#d9480f" },   // a ski tour start (winter.js)
  ];
  const textOf = (h) => { const d = document.createElement("div"); d.innerHTML = String(h || ""); return d.textContent.replace(/\s+/g, " ").trim(); };
  const savedColour = () => { const b = document.body.classList; return b.contains("sport-hunt") ? "#a34f00" : b.contains("sport-fish") ? "#0c8599" : "#0a7d6e"; };
  const colourIn = (h) => { const m = /background(?:-color)?:\s*(#[0-9a-f]{6}|#[0-9a-f]{3})\b/i.exec(h); return m ? m[1] : null; };

  // ---------- each pin's own picture (alex 2026-11-22, "What are those point?": the phone map drew every pin as the same
  // dark square with a map pin, so bike parks, jump parks and pump tracks looked alike, and the riding areas' names were
  // pins too) ----------
  // A pin's box (its colour, round or rounded, its white edge) and its line icon or letter, read off the flat map's own
  // pin and drawn once per look as a picture (2x): sent with the pin as pk (its name) and pic (the picture, on the first
  // pin with it in each send). A riding area's name (words on the flat map, no pin) goes as words only (t: 1, lb: the
  // words, tc: their colour, ts: their size). A pin with an emoji or longer words in its box keeps the app's own picture.
  // App builds before 2026-11-22 ignore pk, pic and t, and draw their own square, as before.
  const pics = new Map();   // look -> picture (base64 PNG), "" while it's being drawn, null if it couldn't be
  // Each pin's look is read once per drawing of its icon (moves send the pins again; reading styles each time is slow).
  let looks = new WeakMap();
  const clear = (c) => !c || c === "transparent" || /rgba\([^)]*,\s*0\)$/.test(c);
  const hash = (str) => { let h = 5381; for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
  // The pin's box: the marker or one of its first children with a colour of its own.
  const boxOf = (el) => {
    const q = [el];
    for (let n = 0; n < q.length && n < 12; n++) {
      const e = q[n], cs = getComputedStyle(e);
      if (!clear(cs.backgroundColor) && e.offsetWidth >= 12) return e;
      q.push(...e.children);
    }
    return null;
  };
  function look(el) {
    const box = boxOf(el);
    if (!box) return null;
    const cs = getComputedStyle(box), w = box.offsetWidth, h = box.offsetHeight, br = parseFloat(cs.borderTopLeftRadius) || 0;
    const mark = box.querySelector(".tf-shut"), svg = [...box.querySelectorAll("svg")].find((x) => !mark || !mark.contains(x)), text = svg ? "" : box.textContent.replace(/\s+/g, "");
    // A slackcountry gate's chip ("GATE", "NO GATE") is drawn as it is, so it reads as a gate and not as one more dark square
    // (alex 2026-11-30, "There is too many point").
    const chip = !svg && box.classList.contains("sc-gate") && /^[\p{L} ]{1,20}$/u.test(box.textContent.trim());   // French: "Barrière"
    if (!svg && !chip && !/^([\p{L}\p{N}]{1,3}|99\+)$/u.test(text)) return null;   // letters with accents too (a rider's initials: É, live.js)   // an emoji or longer words: the app's own picture, as before
    const o = { bg: cs.backgroundColor, w, h, round: /%/.test(cs.borderTopLeftRadius) ? parseFloat(cs.borderTopLeftRadius) >= 50 : br >= Math.min(w, h) / 2 - 0.5, br,
      bw: parseFloat(cs.borderTopWidth) || 0, bc: cs.borderTopColor, fg: cs.color, font: cs.font,
      text: chip ? (cs.textTransform === "uppercase" ? box.textContent.trim().toUpperCase() : box.textContent.trim()) : text,
      svg: svg ? svg.outerHTML : "", sw: svg ? svg.getBoundingClientRect().width || 16 : 0, sh: svg ? svg.getBoundingClientRect().height || 16 : 0 };
    // A chip with a line icon and words (a resort's slackcountry chip, "Whistler Blackcomb · 25 lines", whose skier emoji
    // the page draws as a line icon): its words are drawn too, in a pill, not an empty stretched oval (alex 2026-12-13,
    // iPhone native 3D over Whistler: "Peak to Peak look weird").
    // Only the box's own words count: a pin's badge (a count, "+2", a tag in <b>/<i>) stays on the app's plain icon pin.
    const own = svg && !box.matches(".tf-pin,.sp-pin") ? [...box.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()) : [];
    const words = own.map((n) => n.textContent).join(" ").replace(/\s+/g, " ").trim();
    if (words) {
      const b = box.getBoundingClientRect(), r = svg.getBoundingClientRect(), rg = document.createRange();
      const at = own[0].textContent.search(/\S/);
      rg.setStart(own[0], at); rg.setEnd(own[0], at + 1);
      const at0 = [...rg.getClientRects()].find((q) => q.width > 0) || r;   // where the words really start (no guessed gap)
      const k = b.width ? w / b.width : 1;   // screen rects back to the box's own size (a scaled map pane)
      Object.assign(o, { label: words, round: false, br: Math.min(br, h / 2), sx: (r.left - b.left) * k, tx: Math.max(r.right - b.left, at0.left - b.left) * k });
    }
    // A count pin's red closure mark (pin-spread.js), on its corner: where it sits, its colours and its sign.
    if (mark) {
      const ms = getComputedStyle(mark), sign = mark.querySelector("svg"), px = (v) => parseFloat(v) || 0, mw = mark.offsetWidth;
      o.mk = { x: w - o.bw - px(ms.right) - mw, y: o.bw + px(ms.top), w: mw, br: px(ms.borderTopLeftRadius), bw: px(ms.borderTopWidth), bg: ms.backgroundColor, bc: ms.borderTopColor, fg: ms.color, svg: sign ? sign.outerHTML : "" };
    }
    o.key = "tfpic2:" + hash(JSON.stringify(o));   // (2: the dark ring, 2026-12-13: a new name so no phone keeps the old picture)
    return o;
  }
  window.tfNativePinLook = (el) => look(el);   // (the phone test reads a chip's look: phone-test.mjs nativeChipCheck)
  function draw(o) {
    pics.set(o.key, "");
    setTimeout(() => { if (pics.get(o.key) === "") { pics.set(o.key, null); resend(60); } }, 1500);   // never came: the app's own square, not no pin
    // (a count pin's closure mark stands out past the corner: the same room on every side, so the pin stays on its spot)
    const S = 2, pad = o.mk ? 7 : 5, c = document.createElement("canvas");
    c.width = (o.w + pad * 2) * S; c.height = (o.h + pad * 2) * S;
    const g = c.getContext("2d");
    g.scale(S, S);
    if (o.alpha) g.globalAlpha = o.alpha;
    const shape = () => {
      g.beginPath();
      if (o.round) g.ellipse(pad + o.w / 2, pad + o.h / 2, o.w / 2, o.h / 2, 0, 0, Math.PI * 2);
      else if (g.roundRect) g.roundRect(pad, pad, o.w, o.h, Math.min(o.br, o.w / 2));
      else g.rect(pad, pad, o.w, o.h);
    };
    // The dark ring and shadow round the white edge, as on the page's pins (pin-spread.js; alex 2026-12-13, native 3D on
    // Satellite at Brandywine: "Icon is not visible enough").
    g.save(); g.shadowColor = "rgba(0,0,0,.6)"; g.shadowBlur = 3; g.shadowOffsetY = 1;   // (inside the 5-point margin)
    g.translate(pad + o.w / 2, pad + o.h / 2); g.scale((o.w + 3) / o.w, (o.h + 3) / o.h); g.translate(-(pad + o.w / 2), -(pad + o.h / 2));
    shape(); g.fillStyle = "rgba(0,0,0,.65)"; g.fill(); g.restore();
    shape(); g.fillStyle = o.bg; g.fill();
    if (o.bw > 0 && !clear(o.bc)) { shape(); g.save(); g.clip(); shape(); g.lineWidth = o.bw * 2; g.strokeStyle = o.bc; g.stroke(); g.restore(); }   // the edge, inside the box as in CSS
    // Sent again once drawn (never from inside pins() itself).
    // (60 ms: its pins wait for it, below, and pictures asked for together come together)
    const done = () => { try { pics.set(o.key, c.toDataURL("image/png").replace(/^data:image\/png;base64,/, "")); } catch { pics.set(o.key, null); } resend(60); };
    const picture = (svg, w, h, fg, ok, no) => {
      let src = svg.replace(/currentColor/g, fg).replace(/^<svg\b[^>]*>/, (t) => t.replace(/\s(?:width|height|color)="[^"]*"/g, ""));
      if (!/xmlns=/.test(src)) src = src.replace(/^<svg/, '<svg xmlns="http://www.w3.org/2000/svg"');
      src = src.replace(/^<svg/, `<svg width="${w}" height="${h}" color="${fg}"`);
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = no;
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(src);
    };
    if (o.svg) {
      picture(o.svg, o.sw, o.sh, o.fg, (img) => {
        g.drawImage(img, o.label ? pad + o.sx : pad + (o.w - o.sw) / 2, pad + (o.h - o.sh) / 2, o.sw, o.sh);
        if (o.label) { g.font = o.font; g.fillStyle = o.fg; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(o.label, pad + o.tx, pad + o.h / 2 + 0.5, Math.max(1, o.w - o.tx - o.bw - 1)); }   // (never past the pill's edge)
        done();
      }, () => { pics.set(o.key, null); resend(60); });
      return;
    }
    if (o.text) { g.font = o.font; g.fillStyle = o.fg; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(o.text, pad + o.w / 2, pad + o.h / 2 + 0.5); }
    if (o.mk) {
      const m = o.mk, x = pad + m.x, y = pad + m.y, box = (d, c) => { g.beginPath(); if (g.roundRect) g.roundRect(x - d, y - d, m.w + 2 * d, m.w + 2 * d, Math.max(0, m.br + d)); else g.rect(x - d, y - d, m.w + 2 * d, m.w + 2 * d); g.fillStyle = c; g.fill(); };
      box(1, "rgba(0,0,0,.65)"); box(0, m.bc); box(-m.bw, m.bg);
      if (m.svg) { const s = 12; picture(m.svg, s, s, m.fg, (img) => { g.drawImage(img, x + (m.w - s) / 2, y + (m.w - s) / 2, s, s); done(); }, done); return; }
    }
    setTimeout(done, 0);
  }

  const lookOf = (el) => {
    const seen = looks.get(el), html = document.body.className + el.className + el.innerHTML;   // body: a focused route shrinks chips
    if (seen && seen.html === html) return seen.lk;
    let lk = null;
    try { lk = look(el); } catch {}
    looks.set(el, { html, lk });
    return lk;
  };
  // A count pin takes the place of the pins it holds: they go in the same send as its picture, drawn first (a moment, 1.5 s at
  // most). Sent before it, they vanished and "99+" came half a second later (alex's recording, 2027-01-01 10:08 PM).
  const countsReady = () => {
    let ok = true;
    const near = window.tfSeen ? window.tfSeen(2) : map.getBounds().pad(2);   // as pins()
    map.eachLayer((l) => {
      if (!l.options || !l.options.tfGroup || !l._icon || l.options.opacity === 0 || !near.contains(l.getLatLng())) return;
      const lk = lookOf(l._icon);
      if (!lk) return;
      if (!pics.has(lk.key)) { try { draw(lk); } catch { pics.set(lk.key, null); } }
      if (pics.get(lk.key) === "") ok = false;
    });
    return ok;
  };
  let groupsSent = [];   // the count pins sent last: { at, gb (their pins' box) }
  let hits = [];   // the pins sent last, by number
  const paneHidden = new Map();
  const hiddenPane = (o) => {
    const name = (o.renderer && o.renderer.options.pane) || o.pane || "markerPane";   // a canvas point: its canvas's pane
    if (!paneHidden.has(name)) { const el = map.getPane(name); paneHidden.set(name, !el || getComputedStyle(el).display === "none"); }
    return paneHidden.get(name);
  };
  // A point the flat map draws on its canvas (Fishing's points) with its pin's html (tfPin): sent as a pin with that
  // picture, not as a dot (the dot is left out of the trails, below). Its picture is read off a copy of the html in a
  // box out of sight, kept per html (alex 2026-12-02: the same pins on the phones as on the website).
  let host = null;
  const copies = new Map();   // html -> element
  const copyOf = (html) => {
    let el = copies.get(html);
    if (el) return el;
    if (!host) { host = document.createElement("div"); host.setAttribute("aria-hidden", "true"); host.style.cssText = "position:absolute;left:-9999px;top:0;pointer-events:none"; document.body.append(host); }
    if (copies.size > 60) { copies.clear(); host.textContent = ""; }
    el = document.createElement("div"); el.innerHTML = html; host.append(el); copies.set(html, el);
    return el;
  };
  const canvasPin = (l) => l instanceof L.CircleMarker && typeof l.options.tfPin === "string" && l.options.interactive !== false && l.listens("click");
  if (N.skip) N.skip((l) => canvasPin(l), "pins");
  function pins() {
    // (and all the ground a tilted native map shows, as the computer's 3D map: index.html tfSeen)
    const out = [], near = window.tfSeen ? window.tfSeen(2) : map.getBounds().pad(2), given = new Set();
    // (a pin not sent this time, such as one now hidden in a group, is no longer found by its old spot: a tap on its
    // group's pin opened that pin's card instead)
    for (const l of hits) { l._tfSent = null; l._tfOff = false; }
    const was = new Set(hits), used = new Set();   // on the phone's map now; the pictures this send needs
    hits = []; groupsSent = []; paneHidden.clear();
    // Native 3D's tilted, turned screen (pin-spread.js), when known: names are kept off the pins there, below.
    const view = window.tfPinSpread && window.tfPinSpread.view ? window.tfPinSpread.view() : null, boxes = [];
    map.eachLayer((l) => {
      const circ = canvasPin(l);
      if (!circ && !tappable(l)) return;
      const o = l.options;
      // Adventure moto's stops (gas, campsites, rec sites, hot springs, shops, ferries, road reports) come here too, as
      // their flat map pins: NativeMoto drew them as plain round dots (alex 2026-12-07, iPhone 303: "Not supposed to see dot").
      if (o.opacity === 0 || hiddenPane(o)) return;
      // Pins that would touch (pin-spread.js, alex 2026-12-13): two side by side go where the flat map shows them, three
      // or more as the one pin with their count (a tap there flies in on app builds that know gb, opens a ring on older).
      const PS = window.tfPinSpread;
      if (PS && PS.hidden(l)) return;
      const at = PS ? PS.spot(l) : l.getLatLng();
      if (!near.contains(at) && !near.contains(l.getLatLng())) return;   // (its own spot too: a pin moved over at the skyline)
      // A pin the flat map hides because it would sit on another (slackcountry.js declutter: names around the Spearhead)
      // stays off here too: the phone map showed them all, as dark squares (alex 2026-11-30, "There is too many point").
      if (!view && l._icon && l._icon.querySelector(".sc-crowd, .jr-crowd")) return;   // and Japan resort chips hidden the same way (jp-resorts.js; Japan report N1)
      const io = circ ? { html: o.tfPin } : o.icon.options || {}, h = io.html, html = (io.className || "") + " " + (h && h.outerHTML != null ? h.outerHTML : String(h || ""));
      const kind = KINDS.find((x) => x.re.test(html));
      // tfSub: what the pin is, from its own sport (Adventure moto's stops: "Gas station", moto.js), in the app's language.
      let name = String(o.tfName || o.title || "").trim(), sub = kind ? t(kind.s) : o.tfSub ? t(o.tfSub) : "";
      if (o.tfSub && name === o.tfSub) name = sub;   // a stop with no name of its own: its kind, translated
      if (kind && kind.k === "search") name = textOf((/class="ps-pin-tx">([^<]*)</.exec(html) || [])[1]) || name.replace(/\s*\(.*\)$/, "");
      if (!name) { const tip = l.getTooltip && l.getTooltip(); name = tip ? textOf(typeof tip.getContent() === "function" ? "" : tip.getContent()) : ""; }
      // The rest keep their whole title as the name ("Trailhead: Lost Lake", "Oboe, north side: slackcountry, outside
      // ski patrol"): which side of the colon is the name differs from pin to pin.
      if (!name) name = textOf(h && h.outerHTML != null ? h.outerHTML : h).slice(0, 40) || t(kind && kind.s ? kind.s : "Pin");
      // A title is the flat map's own English (a marker's title is not on screen, so the page's French never reached
      // it): native 3D showed "Locked gate" and "Trailhead: Lost Lake" in French (MTB bug hunt E6, 2026-12-18). The whole
      // title in French when the app has it, else only its kind before the colon; a place's own name stays as it is.
      else if (o.title && name === String(o.title).trim()) name = titleFr(name);
      // A pin's own words beside it (tfPinDot label: a JMA snow station's depth) go with its name: native 3D draws only the
      // name, so the station showed "Kutchan" with no depth (Japan report N5, 2026-12-16).
      if (circ && o.label && String(o.label) !== name) name = `${name} · ${String(o.label)}`;
      const c = (kind && kind.k === "saved" && savedColour()) || (kind && kind.k !== "ski" && kind.c) || colourIn(html) || (kind && kind.c) || "#1c1c1e";
      const k = kind ? kind.k : "pin";
      const props = { i: hits.length, n: name, s: sub, k, c, nd: k === "search" ? 1 : 0, img: `tfpin:${k}:${c.toLowerCase()}`, r: -(kind ? kind.r : 10 + Math.min(9, (o.zIndexOffset || 0) / 100)) };
      if (o.tfGroup) { groupsSent.push({ at, gb: o.tfGroup.join(",") }); props.gb = o.tfGroup.join(","); props.r = -70; }   // a group's pin: its pins' box (south, west, north, east)
      // Its own picture (above), or a name only.
      const el = circ ? copyOf(o.tfPin) : l._icon;
      const line = el && el.querySelector(".sc-pin");
      if (line) {
        // A slackcountry line's name (a coloured chip on the flat map) goes as its words in the chip's colour, as the
        // riding areas' names do, not as one more dark square with a map pin (alex 2026-11-30, "There is too many
        // point"). The line picked (a light yellow chip) keeps dark words, readable on snow.
        const html = document.body.className + el.className + el.innerHTML, seen = looks.get(el);
        let w = seen && seen.html === html ? seen.w : null;
        if (!w) {
          const cs = getComputedStyle(line), m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(cs.backgroundColor);
          const light = !!m && 0.299 * m[1] + 0.587 * m[2] + 0.114 * m[3] > 160;
          w = { lb: textOf(line.innerHTML), tc: light ? "#1c1c1e" : m ? `#${[m[1], m[2], m[3]].map((v) => (+v).toString(16).padStart(2, "0")).join("")}` : "#e8125c",
            r: line.classList.contains("on") ? 99 : 40 + Math.min(4, (o.len || 0) / 1000) };   // as slackcountry.js declutter
          looks.set(el, { html, w });
        }
        if (w.lb) { props.t = 1; props.lb = w.lb; props.tc = w.tc; props.ts = 11; props.r = -w.r; }
      } else if (el && k !== "search") {
        let lk = lookOf(el);
        // A pin the flat map fades (Adventure moto's older rider road reports) is faded in its picture too.
        const fade = o.opacity > 0 && o.opacity < 1 ? Math.max(0.1, Math.round(o.opacity * 10) / 10) : 1;
        if (lk && fade < 1) lk = { ...lk, alpha: fade, key: lk.key + ":" + fade };
        if (lk) {
          used.add(lk.key);
          if (!pics.has(lk.key)) { try { draw(lk); } catch { pics.set(lk.key, null); } }
          const pic = pics.get(lk.key);
          // Its picture is still being drawn: a new pin comes with it a moment later, not first as the app's plain square
          // that then fades into its real icon (alex's recording 2026-12-30 11:04 PM, Fishing to Hiking). One already on
          // the phone's map keeps the picture it had.
          if (pic === "") {
            if (!was.has(l)) return;
            const old = l._tfPk && pics.get(l._tfPk);
            if (l._tfPk) { props.pk = l._tfPk; used.add(l._tfPk); }
            if (old && !given.has(l._tfPk)) { props.pic = old; given.add(l._tfPk); }
          } else if (pic) l._tfPk = lk.key;
          if (pic) { props.pk = lk.key; if (!given.has(lk.key)) { props.pic = pic; given.add(lk.key); } }
          // Its picture holds its words (a Japan resort chip "Hakuba Happo-one"): no name under it too (tl, app builds
          // from this round; older ones still draw n). Japan report N2.
          // Only when its words are its name: a Skiing snow station's chip holds its reading ("120 cm +5"), not its name.
          if (pic && lk.label && name && lk.label.toLowerCase().includes(name.toLowerCase().split(/[:·]/)[0].trim().slice(0, 12))) props.tl = "";
          if (el.querySelector(".sc-gate")) props.r = -50;   // a gate over the line names around it, as on the flat map
        } else if (/\bride-area\b/.test(el.className)) {
          const tx = el.querySelector("span") || el, cs = getComputedStyle(tx), words = textOf(tx.innerHTML);
          if (words) {
            props.t = 1;
            props.lb = cs.textTransform === "uppercase" ? words.toUpperCase() : words;
            props.tc = /^(#|rgb)/.test(cs.color) ? cs.color : "#1f4a33";
            props.ts = Math.round((parseFloat(cs.fontSize) || 12) * 10) / 10;
          }
        }
      }
      out.push({ type: "Feature", geometry: { type: "Point", coordinates: [Math.round(at.lng * 1e5) / 1e5, Math.round(at.lat * 1e5) / 1e5] }, properties: props });
      if (view) {
        const p = view.to(map.latLngToContainerPoint(at)), nm = el && el.querySelector(NAMES), d = p ? view.drawn(p.k) : 0;
        const pin = nm || circ || !el ? null : el.querySelector(window.tfPinSel || ".tf-pin");
        const w = nm ? nm.offsetWidth || 24 + 6 * nm.textContent.length : (circ && o.side) || (pin && pin.offsetWidth) || 30, h = nm ? nm.offsetHeight || 20 : (circ && o.side) || (pin && pin.offsetHeight) || 30;
        // (as slackcountry.js and jp-resorts.js rank them: the open line, gates, the longer lines, the bigger resorts)
        const rank = !nm ? 1e4 : nm.classList.contains("on") ? 99 : nm.classList.contains("sc-gate") ? 50 : 40 + Math.min(4, o.len ? o.len / 1000 : (o.n || 0) / 25);
        boxes.push({ f: out[out.length - 1], l, name: !!nm, jr: !!nm && nm.classList.contains("jr-pin"), rank, p, w: w * d, h: h * d });
      }
      hits.push(l);
      l._tfSent = at;   // where native 3D shows it: its Details finds it there, even if the flat map moved it since
    });
    // Pictures no pin here needs any more are let go, never one in use: with over 80 looks in view (Japan's resort names),
    // letting them all go at once drew every one again at each send.
    if (pics.size > 80) for (const k of pics.keys()) if (!used.has(k)) pics.delete(k);
    return JSON.stringify({ type: "FeatureCollection", features: view ? namesFit(out, boxes, view) : out });
  }
  // Names (slackcountry lines and gates, resorts) that would sit on a pin or on a bigger name on native 3D's tilted screen
  // are left out until a closer zoom, as on the computer's 3D map (alex 2026-12-18, iPhone native 3D at Niseko: "Niseko
  // Moiwa Ski Resort" on top of a pin). The flat map's own choice (declutter) was made for a view from straight above.
  const NAMES = ".sc-pin, .sc-gate, .sc-resort, .jr-pin";
  // Where each moved name was last sent, so it stays there while there's room (a small move sends nothing new), and the
  // spots before, for a card opened just before the map moved.
  const nameWas = new Map();   // name + own spot -> its spot sent last
  let nameOld = [];            // { at, key }
  const nameKey = (l) => { const a = l.getLatLng(); return `${l.options.title}|${a.lat.toFixed(5)}|${a.lng.toFixed(5)}`; };
  function namesFit(out, boxes, view) {
    if (!boxes.some((b) => b.name)) return out;
    const kept = boxes.filter((b) => !b.name && b.p), off = new Set(), GAP = 5;
    // (a resort's name keeps off the map's own buttons too, on native 3D's own screen as pin-spread.js has them; second look Z23)
    const under = window.tfPinButtons ? window.tfPinButtons({ left: 0, top: 0, width: view.W }).map((k) => ({ p: k, w: k.w, h: k.h })) : [];
    for (const b of boxes.filter((x) => x.name).sort((x, y) => y.rank - x.rank)) {
      // A resort's name goes just beside what it would sit on (pin-spread.js nameAt).
      const key = b.jr ? nameKey(b.l) : "", old = b.p && nameWas.get(key), q = old && view.to(map.latLngToContainerPoint(old));
      const was = q && Math.hypot(q.x - b.p.x, q.y - b.p.y) < 60 ? [q.x - b.p.x, q.y - b.p.y] : null;
      const d = b.p && b.jr && window.tfPinSpread.nameAt ? window.tfPinSpread.nameAt({ x: b.p.x, y: b.p.y, w: b.w, h: b.h }, kept.concat(under).map((k) => ({ x: k.p.x, y: k.p.y, w: k.w, h: k.h })), GAP, was) : null;
      if (d && (d[0] || d[1])) {
        b.p = { ...b.p, x: b.p.x + d[0], y: b.p.y + d[1] };
        const ll = d === was ? old : map.containerPointToLatLng(view.from(b.p));
        if (d !== was) { nameWas.set(key, ll); nameOld.push({ at: ll, key }); if (nameOld.length > 60) nameOld = nameOld.slice(-40); }
        b.f.geometry.coordinates = [Math.round(ll.lng * 1e5) / 1e5, Math.round(ll.lat * 1e5) / 1e5];
        b.l._tfSent = ll;
      }
      if (b.p && (b.rank === 99 || !(b.jr ? kept.concat(under) : kept).some((k) => Math.abs(k.p.x - b.p.x) < (k.w + b.w) / 2 + GAP && Math.abs(k.p.y - b.p.y) < (k.h + b.h) / 2 + GAP))) { kept.push(b); continue; }
      off.add(b.f); b.l._tfSent = null; b.l._tfOff = true;   // (not there: a tap is never its)
    }
    if (!off.size) return out;
    // (a picture goes with the first pin of its look only: with the next one when that name is left out)
    const left = out.filter((f) => !off.has(f));
    for (const { properties: q } of off) if (q.pic) { const f = left.find((x) => x.properties.pk === q.pk); if (f) f.properties.pic = q.pic; }
    return left;
  }
  window.tfNativeNamesFit = true;   // slackcountry.js and jp-resorts.js leave the choice to this

  // Details on a pin's card: its own card here, as a tap on it would open it. The pin is found again by where it is
  // (the card gives the pin's own spot), not by its number: the page redraws some pins after every move (huts,
  // webcams), and the numbers sent last may not be the ones the native screen showed. Once the flat map has settled
  // where the native one was. The searched place's pin has no Details (nd): a tap on it here takes it away.
  const tappable = (l) => l instanceof L.Marker && l.options.icon && !l.options.tfYou && l.options.interactive !== false && !l.options.draggable && (l.listens("click") || l.getPopup());
  // Sent again only when they changed: most moves leave the same pins around the view, and the native map reads and
  // lays out every pin again for each send (page test, 2026-11-27: the same pins went with every move).
  let sentPins = null, nextPins = null;
  N.addLayer("pins", () => { const d = nextPins != null ? nextPins : pins(); nextPins = null; sentPins = d; return d; }, (n, latlng) => setTimeout(() => {
    let best = null, bd = 3e-5;
    map.eachLayer((l) => {
      if ((!tappable(l) && !canvasPin(l)) || l._tfOff) return;
      if (!l._tfSent && window.tfPinSpread && window.tfPinSpread.hidden(l)) return;
      const p = l._tfSent || (window.tfPinSpread ? window.tfPinSpread.spot(l) : l.getLatLng()), d = Math.abs(p.lat - latlng.lat) + Math.abs(p.lng - latlng.lng);
      const io = canvasPin(l) ? {} : l.options.icon.options || {}, h = io.html;
      if (d < bd && !/\bps-pin\b/.test(h && h.outerHTML != null ? h.outerHTML : String(h || ""))) { best = l; bd = d; }
    });
    // A count pin's spot changes when the pins are laid out on the flat map again: the one with the same pins.
    const gb = best ? null : groupsSent.find((q) => Math.abs(q.at.lat - latlng.lat) + Math.abs(q.at.lng - latlng.lng) < 3e-5);
    if (gb) map.eachLayer((l) => { if (!best && l.options && l.options.tfGroup && l.options.tfGroup.join(",") === gb.gb) best = l; });
    const nm = best ? null : nameOld.find((q) => Math.abs(q.at.lat - latlng.lat) + Math.abs(q.at.lng - latlng.lng) < 3e-5);
    if (nm) map.eachLayer((l) => { if (!best && tappable(l) && nameKey(l) === nm.key) best = l; });
    if (best) best.fire("click", { latlng: best.getLatLng() });
  }, 350));

  // Sent again as pins come and go (each move redraws some) and as the map follows the native one, once it settles.
  let later = 0, sentAt = -1e9;
  const go = () => {
    later = 0;
    if (!N.isOpen() || (N.draws && !N.draws("pins"))) return;   // nothing would be sent: not worked out either
    // (native 3D just opened: pin-spread.js lays the pins out with its room first; guarded for an older cached copy)
    if (window.tfPinSpread && window.tfPinSpread.fresh) window.tfPinSpread.fresh();
    if (hits.length && !countsReady()) return;   // (each picture sends the pins again once drawn: draw() above)
    const d = pins();
    if (d === sentPins) return;
    nextPins = d; N.send("pins"); nextPins = null; sentAt = performance.now();
  };
  const resend = (ms) => {
    if (!N.isOpen || !N.isOpen()) return;
    clearTimeout(later);
    later = setTimeout(go, ms);
  };
  window.tfNativePinsBusy = () => !!later || [...pics.values()].includes("");   // a send or a picture still on its way (for the tests)
  // Pins added or taken off (a sport picked, a Layers or Key switch): sent at once, then at most every 700 ms while more
  // keep coming, and once more when they stop; a send already waiting (a move's) takes them along. Waiting for them to
  // stop held them back by up to a second (alex 2026-12-07: "Test when you change the keys too", "It too too long too").
  const soon = () => { if (N.isOpen && N.isOpen() && !later) later = setTimeout(go, Math.max(30, sentAt + 700 - performance.now())); };
  map.on("layeradd layerremove", (e) => { if (e.layer instanceof L.Marker || (e.layer instanceof L.CircleMarker && e.layer.options.tfPin)) soon(); });
  // Pins put side by side, grouped or opened in a ring (pin-spread.js) with no pin added or taken off.
  window.addEventListener("tf:pins-spread", () => soon());
  map.on("moveend", () => resend(600));
  // The flat map hid or showed slackcountry names that would overlap (slackcountry.js): the same here.
  window.addEventListener("tf:sc-declutter", () => resend(150));
})();
