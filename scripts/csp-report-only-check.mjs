// Checks the watch-only (report-only) content-security rule: that _headers has it with the directives that make it a
// real backstop, and that the report Worker strips anything personal from addresses before logging. The rule blocks
// nothing (report-only), so this is about keeping the rule and the Worker honest. Added in the security audit 2026-12-31.
import { readFileSync } from "node:fs";

const WORKER_URL = "https://tf-csp-report.trailfinder.workers.dev/";

export function cspReportOnlyProblems() {
  const problems = [];
  let headers;
  try { headers = readFileSync(new URL("../_headers", import.meta.url), "utf8"); }
  catch (e) { return ["csp-report-only-check: can't read _headers: " + e.message]; }

  const line = headers.split("\n").find((l) => /content-security-policy-report-only\s*:/i.test(l));
  if (!line) return ["csp-report-only-check: _headers has no Content-Security-Policy-Report-Only line"];
  const pol = line.replace(/^[^:]*:/, "").trim();
  const need = ["default-src 'self'", "object-src 'none'", "base-uri 'self'", "connect-src 'self'", "report-uri " + WORKER_URL];
  for (const n of need) if (!pol.includes(n)) problems.push(`csp-report-only-check: the rule is missing "${n}"`);
  // A real script-src backstop, not just script-src-attr/-elem: match the directive at a boundary.
  if (!/(^|;)\s*script-src\s/.test(pol)) problems.push("csp-report-only-check: the rule has no script-src backstop");
  // It must stay report-only: never let the enforced header gain a blocking script-src (that is a separate, later change).
  const enforced = headers.split("\n").find((l) => /^\s*content-security-policy\s*:/i.test(l)) || "";
  if (/(^|;|\s)script-src\s/i.test(enforced))
    problems.push("csp-report-only-check: the ENFORCED Content-Security-Policy now has a blocking script-src — that must be its own reviewed change, not slipped in here");

  // The Worker must strip query and fragment (shared-trip links, map positions) from every address before logging.
  let wsrc;
  try { wsrc = readFileSync(new URL("../cloudflare/csp-report/worker.js", import.meta.url), "utf8"); }
  catch (e) { return [...problems, "csp-report-only-check: can't read the report Worker: " + e.message]; }
  const m = wsrc.match(/function cleanUrl\([\s\S]*?\n}/);
  if (!m) { problems.push("csp-report-only-check: the Worker has no cleanUrl()"); return problems; }
  let cleanUrl;
  try { cleanUrl = new Function(m[0] + "; return cleanUrl;")(); }
  catch (e) { problems.push("csp-report-only-check: couldn't load cleanUrl(): " + e.message); return problems; }
  const cases = [
    ["https://trailfinderapp.ca/ride.html?trip=SECRET#48.1,-123.4", "https://trailfinderapp.ca/ride.html"],
    ["https://trailfinderapp.ca/#/share/abc?lat=49.1", "https://trailfinderapp.ca/"],
    ["inline", "inline"],
  ];
  for (const [i, o] of cases) {
    const got = cleanUrl(i);
    if (got !== o) problems.push(`csp-report-only-check: the Worker didn't strip an address right: ${JSON.stringify(i)} -> ${JSON.stringify(got)} (wanted ${JSON.stringify(o)})`);
  }
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const p = cspReportOnlyProblems();
  if (p.length) { console.error(p.join("\n")); process.exit(1); }
  console.log("csp-report-only-check: the watch-only rule and the report Worker are in order.");
}
