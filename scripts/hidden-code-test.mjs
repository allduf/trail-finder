// Hidden code test (security check, alex 2026-12-30). What another person can type or send (feedback, tester sign-ups,
// a phone's name, reported posts, a live group's names, a GPS file) is filled with web page code, then opened: on
// alex's usage page, on the map and in My rides. It must show as plain text and never run. Made-up data only, the
// account server is a stand-in. Shared trips have their own test (shared-trip-test.mjs), sign-in links too.
// Run: node scripts/hidden-code-test.mjs     (ROOT=<folder> tests another copy; PLANT=1 takes the app's own escaping
// away, to see that the test notices)
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { extname, join } from "node:path";
import { chromium } from "playwright";

const ROOT = process.env.ROOT || new URL("..", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
const server = createServer(async (q, r) => {
  const path = decodeURIComponent(q.url.split("?")[0]);
  try {
    const f = join(ROOT, path === "/" ? "index.html" : path); let b = await readFile(f);
    if (process.env.PLANT && /\.(js|html)$/.test(f) && !path.includes("vendor")) b = b.toString().replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\\\"");
    if (q.url.includes("wall=1")) r.setHeader("content-security-policy", WALL);
    r.setHeader("content-type", TYPES[extname(f)] || "application/octet-stream"); r.end(b);
  } catch { r.statusCode = 404; r.end(); }
}).listen(0);
await new Promise((ok) => server.once("listening", ok));
// The site's own headers (_headers), only for the pages opened with ?wall=1: everything else runs without them, so a
// missing esc() can't hide behind them.
const WALL = (await readFile(join(ROOT, "_headers"), "utf8")).match(/Content-Security-Policy: (.+)/)[1];
const SITE = `http://127.0.0.1:${server.address().port}/`;

// Out of a tag, out of an attribute, and a link that runs code.
const X = (n) => `Zz${n}<img src=x onerror=tfEvil('${n}')>"><svg onload=tfEvil('${n}q')>' onmouseover=tfEvil('${n}a') x='`;
const U = "aaaaaaaa-0000-4000-8000-000000000001", at = new Date(Date.now() - 36e5).toISOString(), later = new Date(Date.now() + 36e5).toISOString();
const ADMIN = {
  tf_is_admin: true, tf_is_friend: true, tf_visits_by_kind: [{ device: "d1", kind: X("kind"), days_used: 2, last_day: at.slice(0, 10) }], tf_use_limits: {}, tf_use_roster_get: [X("roster")],
  tf_use_report: ["open", "tap", "sport", "error", "search", "result", "pick", "view", "speed", "crash", "area", "end"].map((kind, i) => ({ device: "d1", label: X("label"), os: X("os"), screen: X("screen"), session: "s1", at, page: X("page"), kind, what: X(`what-${kind}`), ms: i ? 2500 : 0 })),
  tf_use_devices_all: [{ device: "d1", label: X("label2"), os: X("os2"), screen: X("screen2"), first_seen: at, last_seen: at }],
  tf_flag_list: ["report", "photo", "grade", "road"].map((kind, i) => ({ kind, target_id: i + 1, osm_type: "way", flags: 3, reasons: X("reasons"), notes: X("notes"), last_at: at, trail_name: X("trail"), body: X("body"), path: X("path"), poster: U, posted_at: at })),
  tf_friend_list: [{ email: X("friend"), name: X("friendname"), added_at: at, signed_up: true }],
  tf_join_list: [{ id: 1, email: X("join") + "@example.com", phone: "both", sports: ["mtb"], area: X("joinarea"), lang: "en", status: "new", created_at: at, updated_at: at }],
  tf_feedback_list: [{ id: 1, body: X("feedback"), shot: `data:image/jpeg;base64,"${X("shot")}`, sport: X("fbsport"), app_v: X("fbv"), platform: X("fbplat"), page: X("fbpage"), lang: "en", signed_in: true, done: false, created_at: at }],
  live_get: [{ id: "somebody01", name: X("live"), sport: X("livesport"), lat: 50.1, lon: -122.95, acc: 5, speed: 1, due: later, until: later, track: [[50.1, -122.95, 1], [50.11, -122.96, 2]], updated_at: new Date().toISOString(), battery: 50, battery_at: at, meet: { lat: 50.1, lon: -122.9, at: Date.now() } }],
};
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
let bad = 0;
const check = (name, good, why) => { if (!good) bad++; console.log(`${good ? "ok     " : "NOT OK "} ${name}${good ? "" : `: ${why}`}`); };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url"), exp = Math.floor(Date.now() / 1000) + 3600;
const me = { id: U, aud: "authenticated", email: "me@example.com", user_metadata: {}, app_metadata: {} };
const session = { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: U, exp })}.c2ln`, refresh_token: "made-up", token_type: "bearer", expires_in: 3600, expires_at: exp, user: me };

async function open(path, signedIn, act) {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, serviceWorkers: "block" }), ran = new Set();
  await ctx.exposeBinding("tfEvil", (_s, n) => { ran.add(n); });
  await ctx.route((u) => u.hostname !== "127.0.0.1", (rt) => {
    const u = new URL(rt.request().url());
    if (!u.hostname.endsWith(".supabase.co")) return rt.abort();
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (rt.request().method() === "OPTIONS") return rt.fulfill({ status: 200, headers });
    const fn = u.pathname.split("/").pop(), out = fn === "user" ? me : fn in ADMIN ? ADMIN[fn] : [];
    return rt.fulfill({ status: 200, headers, contentType: "application/json", body: JSON.stringify(out) });
  });
  const p = await ctx.newPage(), name = (await readFile(join(ROOT, "account.js"), "utf8")).match(/https:\/\/([a-z0-9]+)\.supabase\.co/)[1];
  await p.goto(SITE + "terms.html");
  await p.evaluate(([k, v]) => { if (v) localStorage.setItem(k, v); }, [`sb-${name}-auth-token`, signedIn ? JSON.stringify(session) : ""]);
  await p.goto(SITE + path, { waitUntil: "domcontentloaded" });
  let shown = "";
  try { shown = await act(p); } catch (e) { shown = ""; console.log("       " + String(e.message).split("\n")[0]); }
  await p.waitForTimeout(600);
  await ctx.close();
  return { ran: [...ran], shown };
}
const texts = (p) => p.evaluate(() => { document.querySelectorAll("details").forEach((d) => { d.open = true; }); return document.body.innerText + [...document.querySelectorAll("input,textarea")].map((e) => e.value).join(" "); });
const has = (r, list) => list.filter((n) => !r.shown.includes("Zz" + n));

{ // alex's own usage page: everything a stranger can send ends up here.
  const r = await open("usage.html", true, async (p) => {
    await p.waitForFunction(() => document.body.textContent.includes("Zzfeedback"), null, { timeout: 20000 });
    let all = await texts(p);
    for (const b of await p.locator("button:visible").all()) {   // every tab and row, but nothing that changes a thing
      if (/remove|delete|done|keep|sign|add|save|invite/i.test(await b.innerText().catch(() => "x"))) continue;
      await b.click({ timeout: 700 }).catch(() => {}); all += await texts(p);
    }
    return all;
  });
  check("the usage page shows what people sent", !has(r, ["feedback", "joinarea", "friend", "notes"]).length, `not shown: ${has(r, ["feedback", "joinarea", "friend", "notes"])}`);
  check("the usage page never runs what people sent", !r.ran.length, r.ran.join(", "));
}
{ // A live group's names, from a link.
  const r = await open("#live=made-up-group-01", false, async (p) => {
    await p.waitForFunction(() => window.tfLive, null, { timeout: 20000 });
    await p.waitForTimeout(2500);
    await p.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); window.tfLive.open(); });
    await p.waitForTimeout(800);
    await p.evaluate(() => document.querySelectorAll("[class*=live] , .leaflet-marker-icon").forEach((e) => e.dispatchEvent(new MouseEvent("click", { bubbles: true }))));
    await p.waitForTimeout(500);
    return texts(p);
  });
  check("live location shows the names in the group", !has(r, ["live"]).length, "the name isn't there");
  check("live location never runs a name", !r.ran.length, r.ran.join(", "));
}
{ // A GPS file somebody sent, opened in My rides.
  const e = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  let pts = ""; for (let i = 0; i < 60; i++) pts += `<trkpt lat="${50.1 + i / 5000}" lon="${-122.95 - i / 5000}"><ele>${700 + i}</ele><time>${new Date(Date.UTC(2026, 6, 1, 10, 0, i * 10)).toISOString()}</time></trkpt>`;
  const gpx = `<?xml version="1.0"?><gpx version="1.1" creator="${e(X("creator"))}" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>${e(X("meta"))}</name><desc>${e(X("metadesc"))}</desc></metadata><wpt lat="50.1" lon="-122.95"><name>${e(X("wpt"))}</name></wpt><trk><name>${e(X("ride"))}</name><desc>${e(X("ridedesc"))}</desc><type>${e(X("type"))}</type><trkseg>${pts}</trkseg></trk></gpx>`;
  const r = await open("ride.html", false, async (p) => {
    await p.waitForFunction(() => window.tfAccount && window.tfAccount.ready, null, { timeout: 20000 });
    await p.locator("#importFiles").setInputFiles({ name: `${X("file").replace(/\//g, "")}.gpx`, mimeType: "application/gpx+xml", buffer: Buffer.from(gpx) });
    await p.waitForFunction(() => document.body.textContent.includes("Zzride"), null, { timeout: 20000 });
    await p.waitForTimeout(1500);
    let all = await texts(p);
    await p.evaluate(() => { location.hash = "#rides"; }); await p.waitForTimeout(1200); all += await texts(p);
    for (const el of await p.locator("text=Zzride").all()) { await el.click({ timeout: 700 }).catch(() => {}); await p.waitForTimeout(400); all += await texts(p); }
    return all;
  });
  check("a GPS file opens in My rides", !has(r, ["ride"]).length, "the ride isn't there");
  check("a GPS file never runs what's in it", !r.ran.length, r.ran.join(", "));
}
{ // The second wall: the browser itself refuses code inside a tag, except the app's own few.
  const own = new Set(), raw = [];
  for (const f of (await readdir(ROOT)).filter((x) => /\.(js|html)$/.test(x))) {
    const src = await readFile(join(ROOT, f), "utf8");
    for (const m of src.matchAll(/<[a-z][^<>]*?\son[a-z]+="([^"$]+)"/g)) own.add(m[1]);
    for (const m of src.matchAll(/href="\$\{esc\([\w.]*(?:website"?\]?|\["(?:reservation|contact):(?:website|url)"\])\)/g)) raw.push(`${f}: ${m[0]}`);
  }
  const missing = [...own].filter((c) => !WALL.includes(createHash("sha256").update(c).digest("base64")));
  check(`the app's own code inside tags (${own.size}) is named in _headers`, own.size > 0 && !missing.length, missing.join(", "));
  check("a map tag never goes straight into a link (anyone can edit the map)", !raw.length, raw.join(", "));
  const r = await open("?wall=1", false, async (p) => {
    await p.waitForFunction(() => document.body && window.tfLive, null, { timeout: 20000 });
    return p.evaluate(async () => {
      const box = document.createElement("div"); document.body.append(box);
      box.innerHTML = "<img src=x onerror=tfEvil('wall')><b onclick=tfEvil('wallclick')>x</b><p><img src=x onerror=\"this.remove()\" class=ownone></p>"; box.querySelector("b").click();
      await new Promise((ok) => setTimeout(ok, 700));
      return `${box.querySelector(".ownone") ? "own refused" : "own ran"}, fonts ${(document.querySelector("link[href*='app-fonts.css']") || {}).media}`;
    });
  });
  check("code inside a tag is refused by the browser", !r.ran.length, r.ran.join(", "));
  check("the app's own still runs, and the fonts load", r.shown === "own ran, fonts all", r.shown);
}
await browser.close(); server.close();
console.log(bad ? `\n${bad} thing(s) went wrong.` : "\nWhat people send stays plain text.");
process.exit(bad ? 1 : 0);
