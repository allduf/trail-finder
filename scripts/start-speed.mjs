// TEMPORARY, never merge: a one-off live check of Mountain biking on the live site from a GitHub runner (the review's
// cloud machine can't reach the weather and trail search servers). Run by hand on this branch only; text results in the log.
import { webkit, devices } from "playwright";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = (...a) => console.log(...a);
const init = () => { try { localStorage.setItem("tf:termsOk", JSON.stringify({ v: 2, at: Date.now() })); localStorage.setItem("tf:sport", '"mtb"'); } catch {} };
async function open() {
  const browser = await webkit.launch();
  const ctx = await browser.newContext({ ...devices["iPhone 15 Pro Max"], geolocation: { latitude: 50.1163, longitude: -122.9574 }, permissions: ["geolocation"], locale: "en-CA", timezoneId: "America/Vancouver", serviceWorkers: "block" });
  await ctx.addInitScript(init);
  const page = await ctx.newPage(); const net = [], errs = [];
  page.on("response", (r) => { const u = r.url(); if (/open-meteo|weather\.gc\.ca|overpass|supabase|openstreetmap\.org\/api/.test(u)) net.push(r.status() + " " + u.split("?")[0].slice(8, 70)); });
  page.on("pageerror", (e) => errs.push(String(e.message).slice(0, 200)));
  const t0 = Date.now(); await page.goto("https://trailfinderapp.ca/", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(() => window.tfNav && window.tfNav.ways && window.tfNav.ways().length > 50, null, { timeout: 30000 }).catch(() => {});
  out(`[open] trail lines after ${Date.now() - t0} ms`);
  await sleep(4000); await page.locator("text=Got it >> visible=true").click({ timeout: 1500 }).catch(() => {});
  return { browser, page, net, errs };
}
const vis = (page, max = 4000) => page.evaluate((max) => { const o = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { const p = n.parentElement; if (!p || !n.nodeValue.trim()) continue; if (p.closest("script,style,.leaflet-control-container")) continue; const r = p.getBoundingClientRect(); if (r.width && r.height && r.bottom > 0 && r.top < innerHeight && getComputedStyle(p).visibility !== "hidden") o.push(n.nodeValue.trim().replace(/\s+/g, " ")); } return o.join(" ¦ ").slice(0, max); }, max);
const dlg = (page, max = 5000) => page.evaluate((max) => { const d = [...document.querySelectorAll("dialog[open]")].pop(); return d ? d.innerText.replace(/\n+/g, " ¦ ").slice(0, max) : "(no dialog)"; }, max);
const closeAll = (page) => page.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
const trails = (page) => page.locator(".tabbar button", { hasText: "Trails" }).first().click({ timeout: 5000 }).catch(() => {});
const tally = (net) => { const s = {}; net.forEach((l) => (s[l] = (s[l] || 0) + 1)); return JSON.stringify(s); };
const busy = (x) => /Checking|Loading|Reading|Searching|Looking|Working|Finding|…/.test(x.replace(/Search or ask a question…?/g, ""));
const part = async (name, fn) => { out(`\n\n######## ${name}`); let s; try { s = await open(); await fn(s); } catch (e) { out("PART FAILED:", String(e).slice(0, 400)); } if (s) { out("NET", tally(s.net)); out("PAGE ERRORS", JSON.stringify([...new Set(s.errs)].slice(0, 8))); await s.browser.close().catch(() => {}); } };

await part("1a Where to ride today, live weather", async ({ page }) => {
  await trails(page); await sleep(600); const t = Date.now();
  await page.locator("text=Where to ride today >> visible=true").first().click();
  let x = ""; for (let i = 0; i < 90; i++) { await sleep(1000); x = await dlg(page, 9000); if (x !== "(no dialog)" && !busy(x)) break; }
  out(`settled after ${Date.now() - t} ms`); out("TODAY:", x);
});
for (const name of ["Lord of the Squirrels", "Tommy Moore", "Dark Crystal", "Last Call", "Rush Hour"]) await part(`1b trail card: ${name}`, async ({ page }) => {
  await trails(page); await sleep(500);
  const inp = page.locator("#trailQ >> visible=true").first(); await inp.fill(name); await sleep(2000);
  out("HITS:", (await page.locator("#trailHits").innerText().catch(() => "")).replace(/\n+/g, " ¦ ").slice(0, 600));
  await page.locator(`#trailHits >> text=${name}`).first().click({ timeout: 5000 }).catch(async () => { await inp.press("Enter"); });
  await sleep(15000);
  out("CARD:", await page.evaluate(() => { const b = [...document.querySelectorAll("button")].find((x) => /Ride it/.test(x.innerText) && x.offsetParent); let e = b; while (e && e.scrollHeight < 1200) e = e.parentElement; const t = (e || document.body).innerText.replace(/\n+/g, " ¦ "); const i = t.indexOf("TRAIL CONDITIONS FROM RIDERS"); return t.slice(0, i > 0 ? Math.min(i, 4500) : 4500); }));
});
await part("1c Prime loam, default area", async ({ page, net }) => {
  await trails(page); await sleep(600); const t = Date.now();
  await page.locator(".hub-tiles button:visible").filter({ hasText: "Prime loam" }).first().click();
  let x = ""; for (let i = 0; i < 240; i++) { await sleep(1000); x = await vis(page, 4000); if (i % 30 === 29) out(`  ${i + 1} s: weather calls ${net.filter((l) => /open-meteo/.test(l)).length}, 429s ${net.filter((l) => /^429/.test(l)).length} :: ${(x.match(/Checking[^¦]*/) || [""])[0]}`); if (i > 3 && !busy(x)) break; }
  out(`settled (or gave up) after ${Date.now() - t} ms`); out("PRIME:", x);
  out("ROWS:", await page.evaluate(() => [...document.querySelectorAll("#list li")].slice(0, 40).map((li) => li.innerText.replace(/\n+/g, " / ").slice(0, 110)).join(" ¦ ")));
});
out("\n\n######## 1d four models by hand, Tommy Moore");
try { const r = await fetch("https://api.open-meteo.com/v1/forecast?latitude=50.1387&longitude=-122.9420&current=temperature_2m,snow_depth&models=gem_seamless,ecmwf_ifs025,gfs_seamless,icon_seamless&timezone=auto"); out(r.status, JSON.stringify((await r.json()).current)); } catch (e) { out("failed", String(e)); }
for (const tile of ["New trails", "Near me"]) await part(`2 live trail search: ${tile}`, async ({ page }) => {
  await trails(page); await sleep(600); const t = Date.now();
  await page.locator(".hub-tiles button:visible").filter({ hasText: tile }).first().click();
  let x = ""; for (let i = 0; i < 180; i++) { await sleep(1000); x = await vis(page, 5000); if (i > 3 && !busy(x)) break; }
  out(`settled (or gave up) after ${Date.now() - t} ms`); out("LIST:", x);
  out("STATUS:", await page.evaluate(() => (document.querySelector("#status") || {}).innerText || ""));
  out("SEARCH DETAILS:", await page.evaluate(() => ((document.querySelector("#debug") || {}).innerText || "").slice(0, 2500)));
  out("ROWS:", await page.evaluate(() => [...document.querySelectorAll("#list li")].slice(0, 60).map((li) => li.innerText.replace(/\n+/g, " / ").slice(0, 110)).join(" ¦ ")));
});
await part("3 Ask with Google's AI", async ({ page }) => {
  const qs = ["2-hour loop in prime loam near Squamish tomorrow", "easy loop under 10 km at lost lake", "black trails in the whistler bike park", "New blue trails near Pemberton I haven't ridden", "where is it dry this weekend near Squamish", "is Lord of the Squirrels open", "best trail for a beginner in Whistler"];
  for (const q of qs) {
    await trails(page); await sleep(500);
    const inp = page.locator("#trailQ >> visible=true").first(); await inp.fill(q); await sleep(900);
    const t = Date.now(); await inp.press("Enter"); let x = "";
    for (let i = 0; i < 45; i++) { await sleep(1000); x = await dlg(page, 3500);
      if (/Use Google's AI\?/.test(x)) { await page.locator("dialog[open] input[type=checkbox] >> visible=true").first().check({ timeout: 3000 }).catch(() => {}); await page.locator("dialog[open] button:has-text('Yes, use Google') >> visible=true").first().click({ timeout: 3000 }).catch(() => out("consent click failed")); continue; }
      if (x !== "(no dialog)" && !busy(x)) break; }
    out(`\nQ: ${q} [${Date.now() - t} ms]\nA: ${x === "(no dialog)" ? "NO ANSWER SHEET; page: " + (await vis(page, 1200)) : x}`);
    await closeAll(page); await sleep(400);
  }
});
