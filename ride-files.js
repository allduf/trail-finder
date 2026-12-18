// Reads ride files from other apps (Strava, Garmin, Wahoo and others) for "Import rides" in ride.html.
// GPX, TCX and FIT, plain or gzipped (.gpx.gz, .fit.gz, .tcx.gz, as in Strava's "Download your data" export).
// tfRideFiles.read(file) -> { name, sport, points } with points as [lat, lon, altitude or null, time ms or null, null],
// the same shape Record ride uses. Throws an Error with a plain message when the file can't be read.
// tfRideFiles.lineFile(file) reads a line to follow (GPX, KML, KMZ, GeoJSON), see below.
// tfRideFiles.openZip(file) reads Strava's whole archive (.zip) without unzipping it; stravaCsv reads its activities.csv.
(() => {
  "use strict";

  async function bytesOf(file) {
    let buf = new Uint8Array(await file.arrayBuffer());
    if (buf[0] === 0x1f && buf[1] === 0x8b) {
      if (!window.DecompressionStream) throw new Error("this browser can't unzip .gz files; unzip it first");
      const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
      buf = new Uint8Array(await new Response(stream).arrayBuffer());
    }
    return buf;
  }
  const num = (s) => { const v = parseFloat(s); return Number.isFinite(v) ? v : null; };
  const when = (s) => { const t = s ? Date.parse(s) : NaN; return Number.isFinite(t) ? t : null; };
  const kid = (el, name) => { for (const c of el.children) if (c.localName === name) return c; return null; };
  const text = (el, name) => { const c = el && kid(el, name); return c ? c.textContent.trim() : ""; };

  // ---------- GPX: <trkpt lat lon><ele/><time/></trkpt>, or <rtept> for a planned route ----------
  function gpx(doc) {
    let pts = [...doc.getElementsByTagNameNS("*", "trkpt")];
    if (!pts.length) pts = [...doc.getElementsByTagNameNS("*", "rtept")];
    const trk = doc.getElementsByTagNameNS("*", "trk")[0], meta = doc.getElementsByTagNameNS("*", "metadata")[0];
    // breaks: the index of each later <trkseg>'s first point. A new segment is a Pause (our own export writes one at each
    // Pause, other apps at a pause or a lost signal): no distance, time or climb across it. Read as one list, a 4.00 km
    // ride came back as 15.57 km (MTB bug hunt pass 5, 2026-12-18, D5).
    const breaks = [];
    pts.forEach((p, i) => { if (i && p.parentNode !== pts[i - 1].parentNode) breaks.push(i); });
    return {
      name: text(trk, "name") || text(meta, "name"),
      sport: text(trk, "type"),
      points: pts.map((p) => [num(p.getAttribute("lat")), num(p.getAttribute("lon")), num(text(p, "ele")), when(text(p, "time")), null]),
      breaks,
    };
  }

  // ---------- TCX: <Trackpoint><Time/><Position><LatitudeDegrees/><LongitudeDegrees/></Position><AltitudeMeters/> ----------
  function tcx(doc) {
    const act = doc.getElementsByTagNameNS("*", "Activity")[0];
    return {
      name: text(act, "Notes"),
      sport: act ? act.getAttribute("Sport") || "" : "",
      points: [...doc.getElementsByTagNameNS("*", "Trackpoint")].map((p) => {
        const pos = kid(p, "Position");
        return [num(text(pos, "LatitudeDegrees")), num(text(pos, "LongitudeDegrees")), num(text(p, "AltitudeMeters")), when(text(p, "Time")), null];
      }),
    };
  }

  // ---------- FIT (Garmin's binary format): only the "record" messages (GPS points) are read ----------
  const FIT_EPOCH = 631065600000;              // 1989-12-31 00:00 UTC, in Unix ms
  const SEMI = 180 / 2 ** 31;                  // semicircles to degrees
  function fit(buf) {
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const hsize = buf[0];
    if (buf.length < 12 || String.fromCharCode(buf[8], buf[9], buf[10], buf[11]) !== ".FIT") throw new Error("not a FIT file");
    const end = Math.min(buf.length, hsize + dv.getUint32(4, true));
    const defs = {}, points = [];
    let i = hsize, lastTs = null, sport = "";
    const read = (off, size, base, le) => {
      // base type low 5 bits: 0x00/0x02/0x0A enum/uint8, 0x01 sint8, 0x03 sint16, 0x04 uint16, 0x05 sint32, 0x06/0x0C uint32
      switch (base & 0x1f) {
        case 0x01: return size === 1 ? dv.getInt8(off) : null;
        case 0x03: return size === 2 ? dv.getInt16(off, le) : null;
        case 0x04: case 0x0b: return size === 2 ? dv.getUint16(off, le) : null;
        case 0x05: return size === 4 ? dv.getInt32(off, le) : null;
        case 0x06: case 0x0c: return size === 4 ? dv.getUint32(off, le) : null;
        default: return size === 1 ? dv.getUint8(off) : null;
      }
    };
    while (i < end) {
      const h = buf[i++];
      if (h & 0x80) {                          // compressed timestamp header: a data message with a 5-bit time offset
        const def = defs[(h >> 5) & 3];
        if (!def) throw new Error("damaged FIT file");
        const off = h & 0x1f;
        if (lastTs != null) { let t = (lastTs & ~0x1f) + off; if (off < (lastTs & 0x1f)) t += 32; lastTs = t; }
        i = message(def, i, lastTs);
      } else if (h & 0x40) {                   // definition message
        const le = buf[i + 1] === 0, n = buf[i + 4];
        const def = { le, global: dv.getUint16(i + 2, le), fields: [], size: 0 };
        i += 5;
        for (let k = 0; k < n; k++, i += 3) { def.fields.push([buf[i], buf[i + 1], buf[i + 2]]); def.size += buf[i + 1]; }
        if (h & 0x20) { const nd = buf[i++]; for (let k = 0; k < nd; k++, i += 3) def.size += buf[i + 1]; }
        defs[h & 0x0f] = def;
      } else {
        const def = defs[h & 0x0f];
        if (!def) throw new Error("damaged FIT file");
        i = message(def, i, null);
      }
    }
    function message(def, at, ts) {
      const v = {};
      let off = at;
      for (const [f, size, base] of def.fields) { if (off + size <= buf.length) v[f] = read(off, size, base, def.le); off += size; }
      if (v[253] != null && v[253] !== 0xffffffff) { lastTs = v[253]; ts = v[253]; }
      if (def.global === 20) {                 // record
        const lat = v[0], lon = v[1];
        if (lat != null && lon != null && lat !== 0x7fffffff && lon !== 0x7fffffff && !(lat === 0 && lon === 0)) {
          const alt = v[78] != null && v[78] !== 0xffffffff ? v[78] / 5 - 500 : v[2] != null && v[2] !== 0xffff ? v[2] / 5 - 500 : null;
          points.push([lat * SEMI, lon * SEMI, alt, ts != null ? FIT_EPOCH + ts * 1000 : null, null]);
        }
      } else if (def.global === 18 && v[5] != null && !sport) {   // session: sport 2 cycling, 12 cross-country skiing, 13 alpine skiing, 14 snowboarding, 35 snowshoeing
        // 21 e-biking was not read, so an e-bike ride had no type; 1 running, 11 walking and 17 hiking came in as bike
        // rides (MTB bug hunt pass 5, 2026-12-18, D4)
        sport = { 1: "running", 2: "cycling", 11: "walking", 12: "cross_country_skiing", 13: "alpine_skiing", 14: "snowboarding", 17: "hiking", 21: "e_biking", 35: "snowshoeing" }[v[5]] || "";
      }
      return at + def.size;
    }
    return { name: "", sport, points };
  }

  async function read(file) {
    const buf = await bytesOf(file);
    let out;
    if (buf.length >= 12 && String.fromCharCode(buf[8], buf[9], buf[10], buf[11]) === ".FIT") out = fit(buf);
    else {
      const doc = new DOMParser().parseFromString(new TextDecoder().decode(buf), "application/xml");
      const root = doc.documentElement;
      if (!root || doc.getElementsByTagName("parsererror").length) throw new Error("not a GPX, TCX or FIT file");
      if (root.localName === "gpx") out = gpx(doc);
      else if (root.localName === "TrainingCenterDatabase") out = tcx(doc);
      else throw new Error("not a GPX, TCX or FIT file");
    }
    const ok = (p) => p[0] != null && p[1] != null && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;
    if (out.breaks && out.breaks.length) {   // the breaks follow their points when a bad one is left out
      const at = []; let n = 0;
      out.points.forEach((p) => { at.push(n); if (ok(p)) n++; });
      out.breaks = [...new Set(out.breaks.map((b) => at[b]))].filter((b) => b > 0 && b < n);
    }
    out.points = out.points.filter(ok);
    if (out.points.length < 2) throw new Error("no GPS track in it");
    return out;
  }

  // ---------- ZIP archives (Strava's "Download your data" export), read in place ----------
  // Only the central directory at the end and each entry asked for are read from the file (File.slice), so a
  // several-GB archive full of photos never has to fit in memory. Stored and deflated entries, ZIP64 too.
  async function openZip(file) {
    const at = async (from, len) => new DataView(await file.slice(from, from + len).arrayBuffer());
    const tailLen = Math.min(file.size, 65557), tailFrom = file.size - tailLen, tail = await at(tailFrom, tailLen);
    let e = -1;
    for (let i = tailLen - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error("not a ZIP file");
    let count = tail.getUint16(e + 10, true), dirSize = tail.getUint32(e + 12, true), dirAt = tail.getUint32(e + 16, true);
    const big = (dv, o) => dv.getUint32(o, true) + dv.getUint32(o + 4, true) * 2 ** 32;
    if (e >= 20 && tail.getUint32(e - 20, true) === 0x07064b50) {          // ZIP64: the real numbers are in another record
      const z = await at(big(tail, e - 12), 56);
      if (z.getUint32(0, true) === 0x06064b50) { count = big(z, 32); dirSize = big(z, 40); dirAt = big(z, 48); }
    }
    const dir = await at(dirAt, dirSize), entries = [];
    for (let o = 0, k = 0; k < count && o + 46 <= dirSize; k++) {
      if (dir.getUint32(o, true) !== 0x02014b50) throw new Error("damaged ZIP file");
      const method = dir.getUint16(o + 10, true);
      let csize = dir.getUint32(o + 20, true), size = dir.getUint32(o + 24, true), local = dir.getUint32(o + 42, true);
      const nl = dir.getUint16(o + 28, true), xl = dir.getUint16(o + 30, true), cl = dir.getUint16(o + 32, true);
      const nameBytes = new Uint8Array(dir.buffer, dir.byteOffset + o + 46, nl);
      const name = new TextDecoder().decode(nameBytes);
      for (let x = o + 46 + nl; x + 4 <= o + 46 + nl + xl;) {               // ZIP64 extra field: sizes and offset
        const id = dir.getUint16(x, true), len = dir.getUint16(x + 2, true);
        if (id === 1) {
          let y = x + 4;
          if (size === 0xffffffff) { size = big(dir, y); y += 8; }
          if (csize === 0xffffffff) { csize = big(dir, y); y += 8; }
          if (local === 0xffffffff) local = big(dir, y);
        }
        x += 4 + len;
      }
      if (!name.endsWith("/")) entries.push({ name, size, csize, method, local });
      o += 46 + nl + xl + cl;
    }
    async function bytes(ent) {
      const h = await at(ent.local, 30);
      if (h.getUint32(0, true) !== 0x04034b50) throw new Error("damaged ZIP file");
      const from = ent.local + 30 + h.getUint16(26, true) + h.getUint16(28, true);
      const raw = file.slice(from, from + ent.csize);
      if (ent.method === 0) return new Uint8Array(await raw.arrayBuffer());
      if (ent.method !== 8) throw new Error("packed in a way this app can't read");
      if (!window.DecompressionStream) throw new Error("this browser can't unzip; unzip the archive first and pick the files in its activities folder");
      return new Uint8Array(await new Response(raw.stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
    }
    return { entries, bytes };
  }

  // Strava's activities.csv: one row per activity. Headers follow the account's language, so the columns are found by
  // name in English or French, or else by Strava's usual order (id, date, name, type, …) and the file column by its
  // contents ("activities/123.gpx.gz"). -> Map of file path -> { id, name, type }
  function stravaCsv(text) {
    const rows = [];
    let row = [], cell = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ",") { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    const head = (rows.shift() || []).map((h) => h.replace(/^﻿/, "").trim().toLowerCase());
    const col = (re, d) => { const i = head.findIndex((h) => re.test(h)); return i >= 0 ? i : d; };
    const body = rows.filter((r) => r.length > 3);
    let fc = col(/^(filename|nom du fichier|fichier)$/, -1);
    if (fc < 0) fc = head.findIndex((_, i) => body.some((r) => /^activities\//.test(r[i] || "")));
    const ic = col(/^(activity id|id de l.activit[eé])$/, 0);
    const nc = col(/^(activity name|nom de l.activit[eé])$/, 2);
    const tc = col(/^(activity type|type d.activit[eé])$/, 3);
    const out = new Map();
    if (fc >= 0) body.forEach((r) => { if (r[fc]) out.set(r[fc].trim(), { id: (r[ic] || "").trim(), name: (r[nc] || "").trim(), type: (r[tc] || "").trim() }); });
    return out;
  }
  // A bike ride, from Strava's activity type (English or French) or the file's own sport. null when neither says.
  function isBike(type, sport) {
    const t = String(type || "").trim();
    if (t) return /ride|bik|cycl|mtb|v[ée]lo|vtt|gravel|velomobile|handcycle/i.test(t) && !/virtual|virtuel/i.test(t);
    const s = String(sport || "").trim();
    if (s) return /cycl|bik|mtb|ride|v[ée]lo|^[12]$/i.test(s);
    return null;
  }

  // ---------- lines to follow (a route or a tour someone made): GPX, KML, KMZ, GeoJSON ----------
  // Adventure moto's Open a GPX file and Skiing's Open a file as a tour (moved here from moto.js, 2026-12-10).
  // tfRideFiles.lineFile(file, { gap, most }) -> { lines: [{ name, pts: [[lat, lon]...], km }], wpts: [{ ll, name }] }.
  // Throws Error("big") over 25 MB, Error("bad") when the file is none of these.
  // Flat-earth km, close enough between points metres apart and far quicker than Leaflet's on a file of 50,000 points.
  const nearKm = (a, b) => { const x = (b[1] - a[1]) * Math.cos(((a[0] + b[0]) * Math.PI) / 360), y = b[0] - a[0]; return Math.sqrt(x * x + y * y) * 111.195; };
  const lenKm = (pts) => { let k = 0; for (let i = 1; i < pts.length; i++) k += nearKm(pts[i - 1], pts[i]); return k; };
  const okLL = (p) => Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;
  // Read with one pass over the text, not DOMParser: a 5 MB file took 2.7 s to parse on a slowed phone.
  const unXml = (t) => t.replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1").replace(/&(lt|gt|quot|apos|amp|#\d+|#x[\da-f]+);/gi, (m, e) => ({ lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" })[e.toLowerCase()] || (() => { const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : +e.slice(1); return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ""; })()).trim();
  function gpxLines(text, pieces) {
    const RX = { lat: /\blat\s*=\s*["']\s*([-+.\de]+)/i, lon: /\blon\s*=\s*["']\s*([-+.\de]+)/i };
    const at = (attrs, k) => { const m = RX[k].exec(attrs); return m ? parseFloat(m[1]) : NaN; };
    const lines = [], wpts = [], tag = /<(\/?)(?:[\w-]+:)?(trk|rte|wpt|trkseg|trkpt|rtept|name)\b([^>]*?)(\/?)>|<!--[\s\S]*?-->/g;
    let line = null, wpt = null, inPt = false, m;
    while ((m = tag.exec(text))) {
      const [, close, k, attrs, self] = m;
      if (!k) continue;   // a comment
      if (k === "name") {
        if (close || self || inPt) continue;
        const e = text.indexOf("</", tag.lastIndex), name = unXml(text.slice(tag.lastIndex, e < 0 ? tag.lastIndex : e)).slice(0, 80);
        if (wpt) wpt.name = wpt.name || name; else if (line) line.name = line.name || name;
      } else if (k === "trk" || k === "rte") {
        if (close) { if (line) lines.push(...(pieces ? segLines(line) : [{ name: line.name, pts: line.segs.flat().concat(line.pts) }])); line = null; } else if (!self) line = { name: "", pts: [], segs: [] };
      } else if (k === "trkseg") {
        // Each <trkseg> is its own piece (a pause, a lost signal, a ferry). With o.pieces (Adventure moto) they are joined
        // only where one ends close to where the next starts, never with a straight jump across a gap (ADV bug hunt R12).
        if (!close && !self && line && line.pts.length) { line.segs.push(line.pts); line.pts = []; }
      } else if (k === "wpt") {
        if (close) { if (wpt) wpts.push(wpt); wpt = null; }
        else { const w = { ll: [at(attrs, "lat"), at(attrs, "lon")], name: "" }; if (self) wpts.push(w); else wpt = w; }
      } else if (close) inPt = false;   // </trkpt>, </rtept>
      else {
        const p = [at(attrs, "lat"), at(attrs, "lon")];
        if (line && okLL(p)) line.pts.push(p);
        inPt = !self;
      }
    }
    return { lines, wpts };
  }
  const SEG_JOIN_KM = 0.3;
  function segLines(l) {
    const segs = [...l.segs, l.pts].filter((p) => p.length), out = [];
    for (const p of segs) {
      const last = out[out.length - 1];
      if (last && nearKm(last[last.length - 1], p[0]) <= SEG_JOIN_KM) for (const q of p) last.push(q); else out.push(p.slice());   // a loop, not push(...p): a 100,000-point piece
    }
    if (out.length <= 1) return [{ name: l.name, pts: out[0] || [] }];
    return out.map((pts, i) => ({ name: l.name, part: i + 1, pts }));   // the caller names a part (a track with no name takes the file's)
  }
  // KML (Google Earth, CalTopo, Avenza): each Placemark's LineString or gx:Track is a line, its Point a waypoint.
  // Coordinates are "lon,lat[,height]" (gx:coord "lon lat height").
  function kmlLines(text) {
    const lines = [], wpts = [], mark = /<(?:[\w-]+:)?Placemark\b[\s\S]*?<\/(?:[\w-]+:)?Placemark>/g;
    const nameOf = (b) => { const m = /<(?:[\w-]+:)?name\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?name>/.exec(b); return m ? unXml(m[1]).slice(0, 80) : ""; };
    const coords = (t) => t.trim().split(/\s+/).map((c) => { const v = c.split(","); return [parseFloat(v[1]), parseFloat(v[0])]; }).filter(okLL);
    let m;
    while ((m = mark.exec(text))) {
      const b = m[0], name = nameOf(b);
      let n = 0, l;
      const ls = /<(?:[\w-]+:)?LineString\b[\s\S]*?<(?:[\w-]+:)?coordinates\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?coordinates>/g;
      while ((l = ls.exec(b))) { lines.push({ name, pts: coords(l[1]) }); n++; }
      // Each gx:Track on its own (a gx:MultiTrack holds one per day or per break): never joined across the gap.
      for (const tr of b.matchAll(/<gx:Track\b[\s\S]*?<\/gx:Track>/g)) {
        const gx = [...tr[0].matchAll(/<gx:coord\b[^>]*>([\s\S]*?)<\/gx:coord>/g)].map((c) => { const v = c[1].trim().split(/\s+/); return [parseFloat(v[1]), parseFloat(v[0])]; }).filter(okLL);
        if (gx.length) { lines.push({ name, pts: gx }); n++; }
      }
      if (!n) {
        const pt = /<(?:[\w-]+:)?Point\b[\s\S]*?<(?:[\w-]+:)?coordinates\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?coordinates>/.exec(b);
        const ll = pt && coords(pt[1])[0];
        if (ll) wpts.push({ ll, name });
      }
    }
    return { lines, wpts };
  }
  function geoLines(text) {
    let g;
    try { g = JSON.parse(text); } catch { throw new Error("bad"); }
    const lines = [], wpts = [], pt = (c) => [+c[1], +c[0]];
    const walk = (f, name) => {
      if (!f || typeof f !== "object") return;
      if (f.type === "FeatureCollection") return (f.features || []).forEach((x) => walk(x));
      if (f.type === "Feature") return walk(f.geometry, String((f.properties && (f.properties.name || f.properties.title)) || "").slice(0, 80));
      if (f.type === "GeometryCollection") return (f.geometries || []).forEach((x) => walk(x, name));
      if (f.type === "LineString") lines.push({ name: name || "", pts: (f.coordinates || []).map(pt).filter(okLL) });
      else if (f.type === "MultiLineString") (f.coordinates || []).forEach((c) => lines.push({ name: name || "", pts: c.map(pt).filter(okLL) }));
      else if (f.type === "Point" && f.coordinates) { const ll = pt(f.coordinates); if (okLL(ll)) wpts.push({ ll, name: name || "" }); }
    };
    walk(g);
    return { lines, wpts };
  }
  function linesOf(text, pieces) {
    const head = text.slice(0, 4000);
    if (/<(?:[\w-]+:)?gpx[\s>]/.test(head)) return gpxLines(text, pieces);
    if (/<(?:[\w-]+:)?kml[\s>]/.test(head)) return kmlLines(text);
    if (/^\s*\{/.test(head) && /"type"\s*:/.test(text)) return geoLines(text);
    throw new Error("bad");
  }
  // gap: the least km between kept points; most: at most this many points on a line.
  async function lineFile(file, opt) {
    const o = Object.assign({ gap: 0.025, most: 8000 }, opt);
    if (!file) throw new Error("bad");
    if (file.size > 25e6) throw new Error("big");
    let text;
    const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    if (head[0] === 0x50 && head[1] === 0x4b) {   // a KMZ: a zip with a .kml inside (doc.kml first)
      const z = await openZip(file).catch(() => { throw new Error("bad"); });
      const k = z.entries.filter((e) => /\.kml$/i.test(e.name)).sort((a, b) => (/(^|\/)doc\.kml$/i.test(b.name) ? 1 : 0) - (/(^|\/)doc\.kml$/i.test(a.name) ? 1 : 0))[0];
      if (!k) throw new Error("bad");
      if (k.size > 25e6) throw new Error("big");   // what it unpacks to, not only the file
      text = new TextDecoder().decode(await z.bytes(k).catch(() => { throw new Error("bad"); }));
    } else {
      const buf = await bytesOf(file);
      if (buf.length > 25e6) throw new Error("big");   // a .gpx.gz unpacked
      text = new TextDecoder().decode(buf);
    }
    const got = linesOf(text, o.pieces);
    const thin = (pts) => {
      const gap = Math.max(o.gap, lenKm(pts) / o.most), out = [pts[0]];
      for (let i = 1; i < pts.length - 1; i++) if (nearKm(out[out.length - 1], pts[i]) >= gap) out.push(pts[i]);
      out.push(pts[pts.length - 1]);
      return out;
    };
    return {
      lines: got.lines.filter((l) => l.pts.length > 1).map((l) => { const pts = thin(l.pts); return { name: l.name, ...(l.part ? { part: l.part } : {}), pts, km: lenKm(pts) }; }).filter((l) => l.km >= 0.2),
      wpts: got.wpts.filter((w) => okLL(w.ll)).slice(0, 200),
    };
  }

  // A saved ride's sport, for My rides (ride.html) and the Skiing map's own tours (winter.js isSkiTour): one rule for both.
  // Our own key first (Ride mode saves "mtb" in MTB now); a bike ride by its type (Strava's MountainBikeRide, EBikeRide...)
  // is MTB whatever its name or height; else a ski tour by type or name, or above 1,300 m from November to May (rides
  // saved before they carried a key: older ski tours too). MTB bug hunt 2026-12-15, H3: "Skinny bridges", "Backcountry ride, Chilcotins" and a May
  // ride at Canmore (1,390 m) were filed as ski tours and left My rides. "ski" as a word, not inside "skinny".
  const OWN = ["mtb", "ski", "hunt", "fish", "moto", "hike"];
  const SKI_SPORT = /ski|snow|board/i, SKI_NAME = /\b(ski(s|ing|er|ers|ed|tour\w*)?|skin(s|ning|ned|track\w*)?|splitboard\w*|snowshoe\w*|backcountry ski\w*|pow(der)? (day|run|ski\w*))\b/i;
  const FOOT_SPORT = /hik|walk|run|jog|randonn|marche|course/i;
  function kindOf(r) {
    const t = String((r && r.sport) || "").trim();
    if (OWN.includes(t)) return t;
    // The other sports' types our own GPX export writes (ride.html; MTB bug hunt P6), before the bike check: "motorcycling"
    // has "cycl" in it
    const own = /^(hunting|fishing|motorcycling|hiking)$/i.exec(t);
    if (own) return { hunting: "hunt", fishing: "fish", motorcycling: "moto", hiking: "hike" }[own[1].toLowerCase()];
    if (isBike(t) === true) return "mtb";
    if (SKI_SPORT.test(t)) return "ski";
    // On foot by its type (Strava's Hike, Run, Walk, TrailRun, a watch's running, walking): Hiking's, never a bike ride
    // that marks trails Ridden, and one answer for My rides, Season and sharing (MTB bug hunt pass 5, 2026-12-18, D4, B7).
    if (FOOT_SPORT.test(t)) return "hike";
    if (SKI_NAME.test((r && r.title) || "")) return "ski";
    const m = new Date(r.start).getMonth();
    return (m >= 10 || m <= 4) && Array.isArray(r.points) && r.points.some((p) => p[2] != null && p[2] >= 1300) ? "ski" : "mtb";
  }
  window.tfRideFiles = { read, openZip, stravaCsv, isBike, lineFile, kindOf };
})();
