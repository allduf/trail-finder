// What's in a friend's shared trip shows as plain text, whatever was typed (alex's reel about typing code into an app,
// 2026-12-30: "Look for that pls if we need to change anything?"). For each sport, a full made-up trip is opened from
// its link again and again, each time with one value (or its name) swapped for HTML, then for a link that isn't a web
// address. The check fails if the HTML becomes a real element on the page, or if the link can be tapped.
// Run: node scripts/shared-trip-test.mjs [sport]   (needs the playwright package, Chromium)
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/^\/+/, "") || "index.html", file = normalize(join(root, path));
  try {
    if (!file.startsWith(root) || /^(\.git|scripts)\//.test(path)) throw new Error("not served");
    const body = await readFile(file);
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" }).end(body);
  } catch { if (/\.json$/.test(path)) res.writeHead(200, { "content-type": "application/json" }).end("{}"); else res.writeHead(404).end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const SITE = `http://localhost:${server.address().port}/`;

// ---------- one full trip per sport: every field the group shares ----------
const D1 = "2027-07-03", D2 = "2027-07-04", C = { lat: 50.1, lon: -122.9 };
const TAGS = { website: "https://example.com/", "reservation:website": "https://example.com/book", reservation: "required", charge: "20 CAD", description: "By the lake", operator: "A club", capacity: "8", ele: "900",
  "winter:access": "Ski in", "winter:closure": "Closed in May", "winter:closure:website": "https://example.com/closed", drinking_water: "yes", fee: "yes", phone: "123" };
const spot = (id, name) => ({ id, name, kind: "camp", ...C, info: "info", site: "https://example.com/", ele: 900, tags: TAGS });
const base = {
  hut: { ...spot("h1", "Camp"), beds: 8, url: "https://example.com/" }, name: "Trip", date: D1, nights: 2, people: 3,
  lines: [{ id: "l1", rid: "r1", tour: "t1", name: "Line", label: "Blue", ls: [[[50.1, -122.9], [50.11, -122.91], [50.12, -122.9]]], km: 2.5, c: [50.1, -122.9], day: 0, ab: "Sam" }],
  own: [{ k: "o1", label: "Guitar", ab: "Sam" }], hide: ["x1"], pk: { order: ["o1"], sec: { o1: "Your own items" } }, gear: { o1: "Sam", stove: "Kim" },
  meals: { [`${D1}:supper`]: { what: "Chili", who: "Sam" } }, book: { done: 1, by: "Sam", ref: "A1", cost: 40, note: "n", at: D1 },
  costs: [{ id: "c1", what: "Gas", amt: 30, by: "Sam", ab: "Kim", for: ["Sam", "Kim"] }], notes: [{ id: "n1", at: 1767000000000, by: "Sam", text: "Bring rope" }], nOrd: ["n1"],
  group: [{ k: "g1", n: "Sam" }, { k: "g2", n: "Kim" }],
};
const KITS = {
  ski: { way: { src: "hand", v: 1, name: "Way in", from: "Park and ride", line: [[50.1, -122.9], [50.11, -122.91]], km: 5, up: 400, down: 20, min: 900, max: 1300, hut: 1300, park: 900, hIn: 3, hOut: 2, steep: 32, km30: 0.4, above: 0.2, cls: 1, why: ["steep"] } },
  hike: { sport: "hike", style: "back", camps: { 0: spot("k1", "Lake"), 1: spot("k2", "Ridge") }, start: spot("s1", "Trailhead") },
  bike: { sport: "bike", style: "move", camps: { 0: spot("k1", "Lake"), 1: spot("k2", "Ridge") }, dayOf: { l1: 0 }, cars: [{ id: "v1", who: "Sam", seats: 4, bikes: 2 }], carAt: spot("s1", "Lot"), carEnd: spot("s2", "Lot 2") },
  moto: { sport: "moto", start: spot("s1", "Home"), stops: { 0: spot("k1", "Lodge"), 1: spot("k2", "Camp") }, bikes: { g1: { make: "BMW", n: "GS", tank: 20, use: 5, range: 300, kind: "gas" } } },
  hunt: { sport: "hunt", zone: "2-6", game: ["Deer"], tags: [{ id: "k1", what: "Deer tag", who: "Sam", done: 0 }],
    log: [{ id: "g1", day: D1, at: "07:30", k: "harvest", sp: "Deer", n: 2, sex: "Buck", text: "Ridge", where: "Ridge", ...C, by: "Sam", ab: "Kim" }] },
  fish: { sport: "fish", style: "boat", launch: { id: "w1", name: "Ramp", ...C, facts: "gravel" }, lic: { Sam: 1, g1: 1 },
    catches: [{ id: "f1", sp: "Rainbow trout", date: D1, kept: "kept", len: 40, fly: "Leech", by: "Sam", ab: "Kim", at: "08:00" }, { id: "f2", sp: "Char", date: D2, kept: "released", len: 35, by: "Kim" }] },
};
const clone = (o) => JSON.parse(JSON.stringify(o));
// Every value in the trip, and every name of a value that isn't one of the app's own (a day, a person, an item).
function* spots(o, path = []) {
  for (const k of Object.keys(o)) {
    const p = [...path, k];
    if (o[k] && typeof o[k] === "object") yield* spots(o[k], p); else yield { path: p };
    if (path.length && !Array.isArray(o)) yield { path: p, key: true };
  }
}
function poison(doc, { path, key }, bad) {
  const d = clone(doc), last = path.at(-1); let o = d;
  for (const k of path.slice(0, -1)) o = o[k];
  if (key) { o[bad] = o[last]; delete o[last]; } else o[last] = bad;
  return d;
}

const { chromium } = await import("playwright");
const browser = await chromium.launch();
let bad = 0;
async function sportCheck([kit, extra]) {
  const sport = kit === "bike" ? "mtb" : kit, t0 = Date.now(), found = new Set();
  const ctx = await browser.newContext({ viewport: { width: 430, height: 932 }, hasTouch: true, isMobile: true, locale: "en-CA", serviceWorkers: "block" });
  await ctx.addInitScript((s) => { try { for (const [k, v] of [["tf:todayAuto", "false"], ["trailfinder-signed-in", "1"], ["tf-home-off", "1"], ["tf:sport", JSON.stringify(s)], ["tf:termsOk", JSON.stringify({ v: 99, at: Date.now() })]]) localStorage.setItem(k, v); } catch {} }, sport);
  await ctx.route((u) => u.hostname !== "localhost", (r) => r.abort().catch(() => {}));
  const page = await ctx.newPage();
  if (process.env.DEBUG) page.on("pageerror", (e) => console.log("  page error:", String(e.stack).split("\n").slice(0, 3).join(" ")));
  try {
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForFunction((k) => window.tfTrips && window.tfTrips[k] && window.tfTrips[k].join && window.tfAccount, kit, { timeout: 40_000 });
    const doc = { ...base, ...extra }, all = [...spots(doc)];
    // The trip as sent, first: it must open, or the test below would prove nothing.
    const cases = [{ d: doc, name: "" }];
    for (const s of all) for (const [w, v] of [["HTML", `"'><i class=tf-evil></i>`], ["link", "javascript:void(window.tfEvil=1)"]])
      if (w === "HTML" || !s.key) cases.push({ d: poison(doc, s, v), name: `${w} in ${s.path.join(".")}${s.key ? " (its name)" : ""}` });
    // The same link as a list, and in a copy already on the phone whose link was replaced (it never syncs again).
    const isLink = (s) => !s.key && /^https:/.test(String(s.path.reduce((o, k) => o[k], doc)));
    for (const s of all.filter(isLink)) {
      cases.push({ d: poison(doc, s, ["javascript:void(window.tfEvil=1)"]), name: `link in a list in ${s.path.join(".")}` });
      cases.push({ d: poison(doc, s, "javascript:void(window.tfEvil=1)"), saved: true, name: `saved link in ${s.path.join(".")}` });
    }
    // A list that only pretends to be one: { length: HTML }.
    for (const k of Object.keys(doc)) if (Array.isArray(doc[k])) cases.push({ d: { ...clone(doc), [k]: { length: `"'><i class=tf-evil></i>` } }, name: `HTML as the length of ${k}` });
    const out = await page.evaluate(async ([kit, cases]) => {
      const T = window.tfTrips[kit], hits = [], wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
      let doc = null, opened = "";
      window.tfAccount = { enabled: true, user: null, load: async () => {}, client: { rpc: async (fn, a) => ({ data: fn === "trip_get" ? { rev: 1, by: "Sam", data: JSON.parse(JSON.stringify(doc)) } : { ok: true, rev: (a.p_rev || 1) + 1 } }) } };
      for (const [i, c] of cases.entries()) {
        doc = c.d;
        const id = `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, key = "testkey-000000";
        try {
          if (c.saved) T.start({ id: "s" + i, at: Date.now(), ...doc, share: { id, key, rev: 1, base: doc, by: "Sam", dead: 1, err: "replaced" } }); else await T.join(id, key);
        } catch (e) { if (!i) throw e; }
        await wait(25);
        if (!i) { const t = T.cur(); opened = t && t.name === "Trip" && document.body.textContent.includes("Guitar") ? "" : `the shared trip didn't open (${t ? t.name : "no trip"}: ${[...document.querySelectorAll(".toast,#toast,[role=status]")].map((x) => x.textContent).join(" | ").slice(0, 300)})`; if (opened) return { opened, hits }; }
        const look = (where) => { if (document.querySelector(".tf-evil") || [...document.querySelectorAll("a[href]")].some((a) => a.protocol === "javascript:" && /tfEvil/.test(a.href))) hits.push(c.name + where); };
        look("");
        try { T.list(true); look(", in the list of trips"); } catch {}
        try { T.close(); } catch {}
        for (const el of document.querySelectorAll(".tf-evil")) el.remove();
        for (const a of document.querySelectorAll('a[href*="tfEvil"]')) a.remove();
        for (const k of Object.keys(localStorage)) if (/^tf:.*[tT]rips$/.test(k)) localStorage.setItem(k, "[]");
      }
      return { opened, hits };
    }, [kit, cases]);
    if (out.opened) throw new Error(out.opened);
    out.hits.forEach((h) => found.add(h));
    if (found.size) throw new Error(`runs as code: ${[...found].join("; ")}`);
    console.log(`✓ ${kit}: a friend's shared trip stays text, ${cases.length} made-up trips (${Math.round((Date.now() - t0) / 1000)} s)`);
  } catch (e) { bad++; console.log(`✗ ${kit}: ${String(e.message || e).split("\n")[0].slice(0, 1500)}`); }
  await ctx.close();
}
// Three sports side by side.
const todo = Object.entries(KITS).filter(([kit]) => !process.argv[2] || process.argv[2] === kit);
await Promise.all([0, 1, 2].map(async () => { while (todo.length) await sportCheck(todo.shift()); }));
await browser.close(); server.close();
if (bad) { console.log(`${bad} sport(s) failed`); process.exit(1); }
