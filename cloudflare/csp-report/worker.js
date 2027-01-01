// Reads the browser's Content-Security-Policy reports and writes a cleaned, no-personal-details line to the Worker log,
// so we can watch what a content-security rule WOULD block before we ever turn blocking on (security audit 2026-12-31).
//
// Why a Worker: the website is static (Cloudflare Pages), so it can't take a POST; this small Worker can. It stores
// nothing. It strips anything personal from every address first (a page address can carry a shared-trip link or a map
// position in its "?..." or "#..." part), keeps only scheme + host + path, and logs that. Reports come as the old
// application/csp-report ({"csp-report": {...}}) or the newer application/reports+json ([{type:"csp-violation", body}]).
//
// Set the site's Content-Security-Policy-Report-Only header's "report-uri" (and a report-to group) to this Worker's URL.
// Free plan: well under 100k requests a day. Deploy: Cloudflare account, Workers, no new permission, no cost.

const MAX_BODY = 64 * 1024; // ignore anything bigger than this (a real report is tiny)

// Keep scheme + host + path only. Drops "?query" and "#fragment" (shared-trip links, map positions), user info and port.
function cleanUrl(u) {
  if (!u || typeof u !== "string") return "";
  // CSP can send keywords like "inline", "eval", "data", "blob" as the blocked address: keep those as-is.
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) return u.slice(0, 60).replace(/[?#].*$/, "");
  try {
    const p = new URL(u);
    return p.protocol + "//" + p.host + p.pathname;
  } catch {
    return u.slice(0, 60).replace(/[?#].*$/, "");
  }
}

// One cleaned record from a report body, holding only what helps spot a problem, nothing about the person.
function clean(r) {
  if (!r || typeof r !== "object") return null;
  // Read both the legacy report-uri names (hyphenated) and the Reporting API names (camelCase), so reports sent
  // either way carry their directive and we never silently drop a report-to / reports+json body.
  return {
    d: r["effective-directive"] || r.effectiveDirective || r["violated-directive"] || r.violatedDirective || "",
    blocked: cleanUrl(r["blocked-uri"] || r.blockedURL || ""),
    page: cleanUrl(r["document-uri"] || r.documentURL || ""),
    from: cleanUrl(r["source-file"] || r.sourceFile || ""),
    line: typeof r["line-number"] === "number" ? r["line-number"] : (typeof r.lineNumber === "number" ? r.lineNumber : undefined),
    disp: r.disposition || "report",
  };
}

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors() });
    if (request.method !== "POST") return new Response("", { status: 405, headers: cors() });
    const len = Number(request.headers.get("content-length") || "0");
    if (len > MAX_BODY) return new Response("", { status: 204, headers: cors() });
    let data;
    try {
      // Cap by the real bytes read, not only the Content-Length header (a chunked POST sends none), since this
      // endpoint is public and unauthenticated.
      const text = await request.text();
      if (text.length > MAX_BODY) return new Response("", { status: 204, headers: cors() });
      data = JSON.parse(text);
    } catch { return new Response("", { status: 204, headers: cors() }); }

    const out = [];
    if (data && data["csp-report"]) out.push(clean(data["csp-report"]));          // application/csp-report
    else if (Array.isArray(data)) for (const x of data) {                          // application/reports+json
      if (x && (x.type === "csp-violation" || x.type === "csp")) out.push(clean(x.body));
    } else if (data && data.body) out.push(clean(data.body));

    for (const rec of out) if (rec && rec.d) console.log("csp " + JSON.stringify(rec));
    return new Response("", { status: 204, headers: cors() });
  },
};

function cors() {
  return { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type" };
}
