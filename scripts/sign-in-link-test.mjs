// Sign-in link test (security check, alex 2026-12-30: "can you look for anything like that that we havent tough about?").
// A link to the app could carry somebody else's sign-in: one tap signed the phone in to THEIR account and saved this
// phone's settings (and later its rides) there. A sign-in in the address is never used now.
// Made-up accounts and a stand-in for the account server: nothing reaches the live one.
// Run: node scripts/sign-in-link-test.mjs     (ROOT=<folder> tests another copy, such as main: it must fail there)
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { chromium } from "playwright";

const ROOT = process.env.ROOT || new URL("..", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
const server = createServer(async (q, r) => {
  const path = decodeURIComponent(q.url.split("?")[0]);
  try { const f = join(ROOT, path === "/" ? "index.html" : path), b = await readFile(f); r.setHeader("content-type", TYPES[extname(f)] || "application/octet-stream"); r.end(b); }
  catch { r.statusCode = 404; r.end(); }
}).listen(0);
await new Promise((ok) => server.once("listening", ok));
const SITE = `http://127.0.0.1:${server.address().port}/`;

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url"), exp = Math.floor(Date.now() / 1000) + 3600;
const token = (sub, n = 1) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub, exp, n, aud: "authenticated", role: "authenticated" })}.c2ln`;
const user = (id) => ({ id, aud: "authenticated", email: `${id}@example.com`, user_metadata: {}, app_metadata: {} });
const link = (sub, type) => `#access_token=${token(sub, 2)}&refresh_token=made-up&expires_in=3600&expires_at=${exp}&token_type=bearer&type=${type}`;

const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
let bad = 0;
const check = (name, good, why) => { if (!good) bad++; console.log(`${good ? "ok     " : "NOT OK "} ${name}${good ? "" : `: ${why}`}`); };

async function open(page, hash, signedIn, fresh) {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, serviceWorkers: "block" });
  const saved = [];   // whose account this phone's settings went to
  await ctx.route((u) => u.hostname !== "127.0.0.1", async (rt) => {
    const q = rt.request(), u = new URL(q.url());
    if (!u.hostname.endsWith(".supabase.co")) return rt.abort();
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (q.method() === "OPTIONS") return rt.fulfill({ status: 200, headers });
    let who = ""; try { who = JSON.parse(Buffer.from(q.headers().authorization.split(".")[1], "base64url").toString()).sub; } catch { /* a stranger */ }
    if (u.pathname.endsWith("/auth/v1/token")) return fresh ? rt.fulfill({ status: 200, headers, contentType: "application/json", body: JSON.stringify({ access_token: token(signedIn, 9), refresh_token: "made-up-2", token_type: "bearer", expires_in: 3600, expires_at: exp, user: user(signedIn) }) }) : rt.abort();
    if (q.method() !== "GET" && u.pathname.endsWith("/settings")) saved.push(who);
    return rt.fulfill({ status: 200, headers, contentType: "application/json", body: u.pathname.endsWith("/auth/v1/user") ? JSON.stringify(user(who)) : "[]" });
  });
  const p = await ctx.newPage();
  await p.goto(SITE + "terms.html");   // the same site, before the app opens
  const name = (await readFile(join(ROOT, "account.js"), "utf8")).match(/https:\/\/([a-z0-9]+)\.supabase\.co/)[1];
  await p.evaluate(([k, v]) => { localStorage.setItem("tf:toride", '["w1"]'); if (v) localStorage.setItem(k, v); }, [`sb-${name}-auth-token`,
    signedIn ? JSON.stringify({ access_token: token(signedIn), refresh_token: "made-up", token_type: "bearer", expires_in: 3600, expires_at: exp, user: user(signedIn) }) : ""]);
  await p.goto(SITE + page + hash, { waitUntil: "domcontentloaded" });
  await p.waitForFunction(() => window.tfAccount && window.tfAccount.ready, null, { timeout: 20000 });
  await p.evaluate(() => window.tfAccount.ready);
  await p.waitForTimeout(1500);
  const got = await p.evaluate(() => ({ id: (window.tfAccount.user || {}).id || null, stored: Object.keys(localStorage).filter((k) => /auth-token$/.test(k)).map((k) => JSON.parse(localStorage.getItem(k)).access_token), url: location.href }));
  await ctx.close();
  return { ...got, saved };
}

for (const page of ["index.html", "ride.html"]) {
  let r = await open(page, link("somebody-else", "magiclink"), "");
  check(`${page}: a link with somebody else's sign-in doesn't sign a signed-out phone in`, !r.id && !r.stored.length, `signed in as ${r.id}`);
  check(`${page}: and nothing on the phone is saved to their account`, !r.saved.includes("somebody-else"), "settings were sent");
  check(`${page}: the sign-in is gone from the address`, !/access_token/.test(r.url), r.url.slice(0, 80));
  // On a signed-in phone, also with a forged sign-in of mine beside theirs (my account's code is public).
  const theirs = link("somebody-else", "magiclink").slice(1), mine = link("me", "magiclink").slice(1);
  for (const [how, address] of [["plain", `#${theirs}`], ["theirs in the address, mine after #", `?${theirs}#${mine}`], ["both after #", `#${mine}&${theirs}`], ["encoded", `#access%5Ftoken=${token("somebody-else")}&${mine}`]]) {
    r = await open(page, address, "me");
    check(`${page}: a signed-in phone stays in its own account (${how})`, r.id === "me" && !r.saved.includes("somebody-else") && r.stored[0] === token("me"), `signed in as ${r.id}`);
  }
}
{
  const r = await open("index.html", link("me", "email_change"), "me", true);
  check("after my own \"change my email\" link this phone gets its own fresh sign-in", r.id === "me" && r.stored[0] === token("me", 9), `signed in as ${r.id}`);
}
await browser.close(); server.close();
console.log(bad ? `\n${bad} thing(s) went wrong.` : "\nNo link can sign this phone in.");
process.exit(bad ? 1 : 0);
