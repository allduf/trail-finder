// A club page laid out by trail (r.layout "zones": Powder Mountain's sledwhistler.com since its new site, 2026-12): the
// club's "Today" line, open trails, km groomed in 24 h, last groomed, and each zone with its trails (distance, status,
// last groomed), as the club gives them (live from its groomers' reports on SledPulse). One line per text piece.
// Used by scripts/build-winter.mjs (ONLY=groom) and checked by scripts/groom-zones-check.mjs.
export function zonesReport(body) {
  // Each trail row is an <li> (name, distance, status, last groomed): a "\u0001" line marks where one starts and "\u0002" where
  // a list ends, so a row with an empty cell still reads right.
  const L = body.replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, " ").replace(/<li\b[^>]*>/gi, "\n\u0001\n").replace(/<\/ul>/gi, "\n\u0002\n")
    .replace(/<[^>]+>/g, "\n").replace(/&nbsp;/g, " ").replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&")
    .split("\n").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);
  const after = (k, n = 1, from = 0) => { const i = L.indexOf(k, from); return i < 0 ? "" : L[i + n] || ""; };
  const num = (x) => (/^-?[\d.]+$/.test(x) ? +x : null);
  const start = L.indexOf("Zone by zone");
  const out = { today: after("Today:"), open: num(after("Open trails")), total: num((after("Open trails", 2).match(/of (\d+)/) || [])[1] || ""),
    groomed24km: num(after("Groomed, 24 h")), last: "", zones: [] };
  // "Last groomed": the top box ("--" when none), else the line under the trail list's title (before any table head).
  for (const v of [after("Last groomed"), start < 0 ? "" : after("Last groomed", 1, start)]) if (v && v !== "--" && v !== "\u0001" && v !== "Trail" && !out.last) out.last = v;
  // Zones: a name, then "<n>", "trail(s)", "·", "<km>", "km", "·", then "<a> of <b> open", "all open" or "none open"
  // (a zone of one trail says "all open": 2026-12-19, Base and Metal Dome were left out), then the table head and rows.
  const openOf = (x, n) => { const m = /^(\d+) of (\d+) open$/.exec(x || ""); return m ? [+m[1], +m[2]] : x === "all open" ? [n, n] : x === "none open" ? [0, n] : null; };
  for (let i = Math.max(0, start); i < L.length - 8; i++) {
    if (!/^trails?$/.test(L[i + 2]) || !/^\d+$/.test(L[i + 1])) continue;
    const m = openOf(L[i + 7], +L[i + 1]);
    if (!m) continue;
    const z = { n: L[i], km: num(L[i + 4]), open: m[0], total: m[1], trails: [] };
    let j = i + 8;
    while (j < L.length && L[j] !== "\u0001" && L[j] !== "\u0002") j++;
    while (L[j] === "\u0001") {
      const c = [];
      for (j++; j < L.length && L[j] !== "\u0001" && L[j] !== "\u0002"; j++) c.push(L[j]);
      const k = c.findIndex((x, q) => q > 0 && num(x) != null && c[q + 1] === "km");
      // Last groomed: the club gives how long ago ("Today", "6 days ago") and the time ("Dec 18, 9:48 p.m."). The time is
      // kept, since "Today" is wrong by the next morning; "ago" stays with it for a time from an earlier season.
      const rest = k > 0 ? c.slice(k + 3) : c.slice(2), at = rest.find((x) => /^[A-Z][a-z]{2} \d{1,2}\b/.test(x)) || "";
      const ago = rest.find((x) => x !== at) || "";
      if (c[0]) z.trails.push({ n: c[0], km: k > 0 ? num(c[k]) : null, st: (k > 0 ? c[k + 2] : c[1]) || "", last: at || ago, ...(at && ago ? { ago } : {}) });
    }
    out.zones.push(z);
    i = j;
  }
  if (!out.zones.length && out.open == null) return null;
  const lines = [out.today && `Today: ${out.today}`, out.open != null && `Open trails: ${out.open}${out.total != null ? ` of ${out.total}` : ""}`,
    out.groomed24km != null && `Groomed in the last 24 h: ${out.groomed24km} km`, `Last groomed: ${out.last || "not given"}`,
    ...out.zones.map((z) => `${z.n}: ${z.open} of ${z.total} trails open${z.km != null ? ` (${z.km} km)` : ""}`)].filter(Boolean);
  return { z: out, text: lines.join("\n") };
}
