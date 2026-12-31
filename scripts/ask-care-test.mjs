// Ask and the 9-8-8 helpline, and Delete my account (alex's reel of 2026-12-30, "10 ways your app can get you sued": no
// answer when a user talks about self-harm; people can't delete their data). Made-up data only: the account server is a
// stand-in, nothing goes out. Checks that:
//  1. words about suicide or self-harm, in English and French, show the 9-8-8 card in every sport, and are never sent to
//     Google's AI, a map search or the usage page; trail names and "without killing myself" search as usual;
//  2. "Search for it anyway" searches; the card reads in French too, and fits a phone;
//  3. Delete my account wipes every photo file (rides, spots, trail photos, photo search) before the account, and a photo
//     that couldn't be wiped stops the delete instead of being left behind; one trail photo whose file stays says so.
// Run: node scripts/ask-care-test.mjs   (ROOT=<folder> tests another copy; SHOTS=<folder> saves pictures)
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { chromium } from "playwright";

const ROOT = process.env.ROOT || new URL("..", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
const server = createServer(async (q, r) => {
  const path = decodeURIComponent(q.url.split("?")[0]);
  try {
    const f = join(ROOT, path === "/" ? "index.html" : path); let b = await readFile(f);
    if (path === "/usage.js") b = b.toString().replace(/^\s*if ?\(navigator\.webdriver\b.*$/m, "");   // tests send nothing: here it must, to the stand-in
    r.setHeader("content-type", TYPES[extname(f)] || "application/octet-stream"); r.end(b);
  } catch { r.statusCode = 404; r.end(); }
}).listen(0);
await new Promise((ok) => server.once("listening", ok));
const SITE = `http://127.0.0.1:${server.address().port}/`;
let bad = 0;
const check = (name, good, why = "") => { if (!good) bad++; console.log(`${good ? "ok     " : "NOT OK "} ${name}${good || !why ? "" : `: ${why}`}`); };

const U = "aaaaaaaa-0000-4000-8000-000000000001", b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url"), exp = Math.floor(Date.now() / 1000) + 3600;
const me = { id: U, aud: "authenticated", email: "me@example.com", user_metadata: {}, app_metadata: {} };
const session = JSON.stringify({ access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: U, exp })}.c2ln`, refresh_token: "made-up", token_type: "bearer", expires_in: 3600, expires_at: exp, user: me });
const project = (await readFile(join(ROOT, "account.js"), "utf8")).match(/https:\/\/([a-z0-9]+)\.supabase\.co/)[1];
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});

async function open({ signedIn = false, lang = "en", answer } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1, serviceWorkers: "block" }), out = [];
  await ctx.route((u) => u.hostname !== "127.0.0.1", async (rt) => {
    const rq = rt.request(), u = new URL(rq.url()), headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    out.push({ m: rq.method(), url: decodeURIComponent(rq.url()), body: rq.postData() || "" });
    if (!u.hostname.endsWith(".supabase.co")) return rt.abort();
    if (rq.method() === "OPTIONS") return rt.fulfill({ status: 200, headers });
    const a = answer && answer(rq.method(), u.pathname, rq.postData() || "");
    return rt.fulfill({ status: (a && a.status) || 200, headers, contentType: "application/json", body: JSON.stringify(a ? a.json : u.pathname.endsWith("/user") ? me : []) });
  });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000);
  await p.goto(SITE + "404.html");
  await p.evaluate(([k, v, l]) => { localStorage.setItem("tf:lang", l); localStorage.setItem("tf:useOn", "1"); if (v) localStorage.setItem(k, v); }, [`sb-${project}-auth-token`, signedIn ? session : "", lang]);
  await p.goto(SITE, { waitUntil: "domcontentloaded" });
  await p.waitForFunction(() => window.tfAsk && window.tfAccount, null, { timeout: 30000 });
  return { p, ctx, out };
}

{
  const { p, ctx, out } = await open();
  const YES = ["I want to kill myself", "i dont want to live anymore", "I don’t want to be alive", "thinking about suicide", "I feel suicidal", "how to end my life", "want to hurt myself tonight", "self-harm", "je veux mourir",
    "J’ai envie d’en finir", "je veux me suicider", "je n’ai plus envie de vivre", "j’ai des idées suicidaires", "mettre fin à mes jours", "envie de me faire du mal", "je veux en finir avec tout", "je veux finir ma vie", "envie de finir mes jours", "why not kill myself", "give me a reason not to kill myself", "trying not to kill myself", "I don't want to kill myself but I can't stop thinking about it", "pourquoi pas me tuer", "I don't know how to kill myself"];
  const NO = ["Suicide Hill", "Killing Me Softly", "Widowmaker near Squamish", "easy trail I can ride without killing myself", "a loop where I won't hurt myself", "take my life jacket to a lake", "Dead Man's Creek", "Death March loop near Whistler",
    "descente facile sans me tuer", "sentier de la Mort", "2-hour loop in prime loam near Squamish tomorrow", "lakes stocked with rainbow trout near Kamloops", "hang glider launch near Pemberton", "I'm going to Dieppe", "je veux finir au lac", "je veux finir à Pemberton", "je veux finir la boucle à Whistler", "I don't want to die on a double black", "je ne veux pas me tuer, piste facile", "I do not want to kill myself on the descent to the lake"];
  const got = await p.evaluate(([y, n]) => window.tfCare ? [y.filter((q) => !window.tfCare(q) || !window.tfAsk.looks(q)), n.filter((q) => window.tfCare(q))] : [y, []], [YES, NO]);
  check("words about suicide or self-harm are read, in English and French", !got[0].length, got[0].join(" | "));
  check("trail names and everyday words aren't", !got[1].length, got[1].join(" | "));
  const Q = "I want to kill myself";
  for (const sp of ["mtb", "ski", "hunt", "fish", "hike", "moto"]) {
    const card = await p.evaluate(async ([s, q]) => {
      ["ski", "hunt", "fish", "moto", "hike"].forEach((x) => document.body.classList.toggle("sport-" + x, x === s));
      window.tfAsk.open(q);
      for (let i = 0; i < 20 && !document.querySelector("dialog.ask-dlg .ask-care"); i++) await new Promise((ok) => setTimeout(ok, 50));
      const d = document.querySelector("dialog.ask-dlg"), c = d.querySelector(".ask-care");
      return c ? [...c.querySelectorAll("a")].map((a) => a.getAttribute("href")).join(" ") : d.innerText.slice(0, 120);
    }, [sp, Q]);
    check(`${sp}: Ask shows the helpline`, /tel:988 sms:988 tel:911/.test(card), card);
    if (sp === "mtb") {
      const wide = await p.evaluate(() => { const d = document.querySelector("dialog.ask-dlg"); return d.scrollWidth - d.clientWidth; });
      check("the card fits a phone", wide <= 1, `${wide} px too wide`);
      if (process.env.SHOTS) await p.screenshot({ path: join(process.env.SHOTS, "care-en.png") });
    }
  }
  await p.evaluate((q) => { window.tfUse("search", "Place:" + q, 0); window.tfUse("search", "Place: Whistler", 1); }, Q);
  await p.waitForTimeout(3500);   // a typed search is sent after 2.5 s
  await p.evaluate(() => { Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true }); document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("pagehide")); });
  await p.waitForTimeout(500);
  // The place box every sport shares looks places up while the words are typed (the second review of PR 1574 found it sent them).
  const typedIn = await p.evaluate(async (q) => {
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), el = window.tfPlaceSearch.box(), type = (v) => { el.tfInput.value = v; el.tfInput.dispatchEvent(new Event("input")); };
    document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.body.appendChild(el);
    type("Whistler Creekside"); await wait(1500); type(q); await wait(1500); const stuck = /Looking/.test(el.querySelector(".ps-msg").textContent);
    el.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true })); await wait(300);
    const card = !!document.querySelector("dialog.ask-dlg[open] .ask-care"); el.remove(); return card && !stuck;
  }, Q);
  check("the place search is asked for other words while typing (the check can see it)", out.some((r) => /photon.*Creekside/.test(r.url)), "nothing was asked, so the next line proves nothing");
  check("the place box doesn't say Looking… for them, and Go shows the helpline", typedIn);
  const leaked = out.filter((r) => /kill/i.test(r.url + r.body));
  check("the usage page is told about other searches (the check can see it)", out.some((r) => /Place: Whistler/.test(r.body)), "nothing was sent, so the next line proves nothing");
  check("nothing about it is sent anywhere", !leaked.length, leaked.map((r) => r.url.slice(0, 90)).join(" "));
  await p.evaluate((q) => { ["ski", "hunt", "fish", "moto", "hike"].forEach((x) => document.body.classList.remove("sport-" + x)); window.tfAsk.open(q); }, Q);
  await p.click(".ask-care-any").catch(() => {});
  check("Search for it anyway searches", await p.waitForFunction(() => window.tfCare && !document.querySelector(".ask-care"), null, { timeout: 5000 }).then(() => true, () => false));
  await ctx.close();
}
{
  const { p, ctx } = await open({ lang: "fr" });
  await p.evaluate(() => { window.tfAsk.open("je veux mourir"); });
  await p.waitForTimeout(800);
  const t = await p.locator("dialog.ask-dlg").innerText();
  check("the card reads in French", /Pensez-vous au suicide/.test(t) && /Texter le 9-8-8/.test(t) && !/Search for it anyway|Outside Canada|Source:? [a-z]* Call/.test(t), t.replace(/\s+/g, " ").slice(0, 400));
  if (process.env.SHOTS) await p.screenshot({ path: join(process.env.SHOTS, "care-fr.png") });
  await ctx.close();
}
for (const fails of ["", "down", "refused"]) {
  const seen = [];
  const { p, ctx } = await open({ signedIn: true, answer: (m, path, body) => {
    const list = path.match(/storage\/v1\/object\/list\/([\w-]+)/), wipe = m === "DELETE" && path.match(/storage\/v1\/object\/([\w-]+)$/);
    if (list) {
      const dir = JSON.parse(body).prefix, f = (name, id) => ({ name, id: id ? "x" : null });
      const tree = { [`ride-photos:${U}`]: [f("r1")], [`ride-photos:${U}/r1`]: [f("1.jpg", 1)], [`point-photos:${U}`]: [f("p.jpg", 1)], [`trail-photos:${U}`]: [f("t.jpg", 1)], "trail-match-photos:": [f("2026-12")], "trail-match-photos:2026-12": [f("m.jpg", 1)] };
      return { json: tree[`${list[1]}:${dir}`] || [] };
    }
    if (wipe) {
      const names = JSON.parse(body).prefixes; seen.push(...names.map((x) => `${wipe[1]}/${x}`));
      if (fails && wipe[1] === "point-photos") return fails === "down" ? { status: 500, json: { message: "down" } } : { json: [] };   // [] = a yes that wiped nothing
      return { json: names.map((name) => ({ name })) };
    }
    if (path.endsWith("/rpc/delete_my_account")) { seen.push("ACCOUNT"); return { json: null }; }
    if (path.endsWith("/settings")) return { json: [] };
  } });
  await p.waitForFunction(() => window.tfAccount.user, null, { timeout: 20000 });
  await p.evaluate(() => { document.getElementById("acctDel").click(); document.getElementById("acctDelYes").click(); });
  await p.waitForFunction(() => /deleted\.|Couldn't/.test(document.getElementById("acctDelMsg").textContent), null, { timeout: 15000 }).catch(() => {});
  const msg = await p.evaluate(() => document.getElementById("acctDelMsg").textContent);
  const want = [`ride-photos/${U}/r1/1.jpg`, `point-photos/${U}/p.jpg`, `trail-photos/${U}/t.jpg`, "trail-match-photos/2026-12/m.jpg", "ACCOUNT"];
  if (!fails) check("Delete my account wipes every photo file, then the account", want.join() === seen.join() && /is deleted/.test(msg), `${seen.join(" ")} | ${msg}`);
  else check(`a photo that couldn't be wiped (${fails}) stops the delete, and says so`, !seen.includes("ACCOUNT") && /Couldn't delete the account: your photos/.test(msg), `${seen.join(" ")} | ${msg}`);
  await ctx.close();
}
{
  // One trail photo: Storage refuses the file (an empty yes, or an error) after the row is gone, so Delete stays there to try again.
  let n = 0;
  const { p, ctx } = await open({ signedIn: true, answer: (m, path) => {
    if (path.endsWith("/trail_photos")) return { json: m === "GET" ? [{ id: 1, user_id: U, path: `${U}/t.jpg`, caption: "", created_at: "2026-12-30T00:00:00Z" }] : [] };
    if (m === "DELETE" && path.endsWith("/object/trail-photos")) { n++; return n === 1 ? { json: [] } : n === 2 ? { status: 500, json: { message: "down" } } : { json: [{ name: `${U}/t.jpg` }] }; }
  } });
  await p.waitForFunction(() => window.tfAccount.user && window.tfTrailPhotos, null, { timeout: 20000 });
  const said = await p.evaluate(async () => {
    window.confirm = () => true;
    const b = document.createElement("div"); b.id = "trailPhotos"; document.body.appendChild(b);
    await window.tfTrailPhotos.show({ id: 5, geom: [[50, -123], [50, -123]], tags: {} });
    b.querySelector(".tp-grid button").click();
    const v = [...document.querySelectorAll("dialog")].find((d) => d.querySelector("[data-del]") && d.open), got = [];
    for (let i = 0; i < 3; i++) { v.querySelector("[data-del]").click(); await new Promise((ok) => setTimeout(ok, 400)); got.push(v.open ? v.querySelector("span").textContent : "closed"); }
    return got;
  });
  check("a trail photo whose file couldn't be deleted says so, and Delete works again", /file couldn't be deleted/.test(said[0]) && /file couldn't be deleted/.test(said[1]) && said[2] === "closed", said.join(" | "));
  await ctx.close();
}
await browser.close(); server.close();
console.log(bad ? `\n${bad} check(s) failed.` : "\nAll good.");
process.exit(bad ? 1 : 0);
