// Hiking and Hunting bug hunt (alex's Friday burn, 2026-12-18): the checks that need the real page.
// Called by scripts/phone-test.mjs with its own helpers: hikeHunt6Check({ phone, step, SITE, wait, SPORTS }).
// What this hunt found, each step below failing before its fix:
//  - Place cards wrote OpenStreetMap's values as typed: "1 spots" (and "spots", which French read as "endroits" for a
//    parking lot), "2.50 CAD/hour", an operator "None", hours code "Mo-Su,PH 00:00+", "lean to"; and a crag mapped
//    "climbing:sport=15" (15 sport routes) never said "Sport climbing" (Storybook Crag, Whistler).
//  - Kees and Claire Hut showed its price and its 38 beds twice on one card (the facts line and the club's box), and a
//    place with no name said its kind twice ("Hut or shelter" over "Hut or shelter").
//  - Every trip planner's forecast line showed the browser's own error: "Couldn't load the forecast (Failed to fetch)."
//  - Inside a town, Hunting's card warned "Shooting is often banned here" and still showed "In season today" and
//    "Plan a hunting trip here" (alex chose to drop them, 2026-12-18).
//  - With no weather, Hunting's Light and moon times were on the phone's clock with no zone named (Pacific times for Quebec).
// The places are made up (in the Whistler zone's places file, which is stubbed); Kees and Claire Hut is data/huts.json's.

const PLACES = { v: 1, builtAt: new Date().toISOString(), p: [
  ["n9100001", "climb", 50.0941, -123.0183, "Test Crag", { climbing: "crag", "climbing:sport": "15", "climbing:routes": "15", fee: "no" }],
  ["n9100002", "park", 50.0951, -123.0153, "Test Lot One", { amenity: "parking", capacity: "1", charge: "2.50 CAD/hour", operator: "None" }],
  ["n9100003", "park", 50.0961, -123.0123, "Test Lot Two", { amenity: "parking", capacity: "6", charge: "18.00 CAD", opening_hours: "Mo-Su,PH 00:00+" }],
  ["n9100004", "wc", 50.0971, -123.0093, "Test Toilets", { amenity: "toilets", opening_hours: "Mo-Su 06:00-22:00" }],
  ["n9100005", "hut", 50.0981, -123.0063, "", { shelter_type: "lean_to" }],
  ["n9100006", "park", 50.0991, -123.0033, "Test Lot Three", { amenity: "parking", opening_hours: "Mo-Su off" }],
  ["n9100007", "park", 50.1001, -123.0003, "Test Lot Four", { amenity: "parking", opening_hours: "May-Oct 07:00-21:00" }],
] };

export async function hikeHunt6Check(h) {
  const { phone, step, SITE, wait, SPORTS } = h;
  const json = (r, body) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
  async function open(sport, setup) {
    const p = await phone(), { page } = p;
    if (setup) await setup(page);
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(500);
    await page.keyboard.press("Escape").catch(() => {});
    await page.evaluate((s) => { const el = document.getElementById("sport"); el.value = s; el.dispatchEvent(new Event("change")); }, sport);
    await page.waitForFunction((s) => document.body.classList.contains("sport-" + s), sport, { timeout: 15_000 });
    return p;
  }

  if (SPORTS.includes("hike")) {
    const p = await open("hike", (page) => page.route("**/data/hike-places-wh.json*", (r) => json(r, PLACES)));
    const { page } = p;
    try {
      await page.waitForFunction(() => window.tfHike && window.tfHike.trip, null, { timeout: 15_000 });
      await page.evaluate(() => { window.tfLeaflet.setView([50.096, -123.012], 15); });
      await page.waitForFunction(() => !!window.tfHike.trip.place("n9100001"), null, { timeout: 20_000 });
      await step(p, "hikehunt", "Hiking and Hunting bug hunt: place facts read in the app's words", async () => {
        const f = await page.evaluate(() => Object.fromEntries(["n9100001", "n9100002", "n9100003", "n9100004", "n9100005", "n9100006", "n9100007"].map((id) => [id, window.tfHike.trip.placeFacts(window.tfHike.trip.place(id)).join(" · ")])));
        const want = { n9100001: "Sport climbing · 15 climbing routes · Free", n9100002: "1 parking space · $2.50 an hour", n9100003: "6 parking spaces · $18.00 · Open at all hours", n9100004: "Hours: 06:00-22:00", n9100005: "Lean-to",
          n9100006: "Listed as closed", n9100007: "Hours vary: see OpenStreetMap" };
        const bad = Object.keys(want).filter((k) => f[k] !== want[k]).map((k) => `"${f[k]}" (expected "${want[k]}")`);
        if (bad.length) throw new Error("a place card's facts read " + bad.join(", "));
      }, 300);
      await step(p, "hikehunt", "Hiking and Hunting bug hunt: a place with no name says its kind once", async () => {
        await page.evaluate(() => window.tfHike.trip.openPlace("n9100005"));
        await page.waitForSelector("#hkPlace header h3", { timeout: 8000 });
        const r = await page.evaluate(() => { const el = document.getElementById("hkPlace"); return { h: el.querySelector("header h3").textContent, kinds: (el.innerText.match(/Hut or shelter/g) || []).length }; });
        if (r.h !== "Hut or shelter" || r.kinds !== 1) throw new Error(`the card's title is "${r.h}" and "Hut or shelter" shows ${r.kinds} times`);
      }, 800);
      await step(p, "hikehunt", "Hiking and Hunting bug hunt: a club hut's price and beds show once", async () => {
        await page.evaluate(() => { window.tfLeaflet.setView([50.022, -122.872], 14); });
        await page.waitForFunction(() => !!window.tfHike.trip.place("jkeesclaire"), null, { timeout: 20_000 });
        await page.evaluate(() => window.tfHike.trip.openPlace("jkeesclaire"));
        await page.waitForFunction(() => /Book before you go|Hut facts from the club/.test(document.getElementById("hkPlace").innerText), null, { timeout: 8000 });
        const t = await page.evaluate(() => document.getElementById("hkPlace").innerText);
        const n = (re) => (t.match(re) || []).length;
        if (n(/\$50 \+ tax/g) !== 1 || n(/38 beds/g) !== 1) throw new Error(`price shows ${n(/\$50 \+ tax/g)} times and "38 beds" ${n(/38 beds/g)} times on Kees and Claire Hut's card`);
      }, 800);
    } finally { await p.ctx.close().catch(() => {}); }
  }

  if (SPORTS.includes("hunt")) {
    // The weather is cut off, as everywhere in the phone test: the browser's fetch fails with its own words.
    const p = await open("hunt");
    const { page } = p;
    try {
      await page.waitForFunction(() => window.tfHunt && window.tfHunt.spot, null, { timeout: 15_000 });
      await page.evaluate(() => { window.tfLeaflet.setView([50.6, -121.0], 11); window.tfHunt.spot(50.6, -121.0); });
      await step(p, "hikehunt", "Hiking and Hunting bug hunt: a trip's failed forecast says why in plain words", async () => {
        await page.locator("#huntPane button:has-text('Plan a hunting trip here')").first().click({ timeout: 15_000 });
        await page.waitForFunction(() => /Couldn't load the forecast/.test(document.body.innerText), null, { timeout: 20_000 });
        const line = await page.evaluate(() => (document.body.innerText.match(/Couldn't load the forecast[^\n]*/) || [""])[0]);
        if (line !== "Couldn't load the forecast (no signal or the weather service is busy).") throw new Error(`the trip's forecast line reads "${line}"`);
      }, 800);
      // Q1 (alex 2026-12-18, "Drop the invites in towns"): inside a town (Whistler) the card leads with the warning and
      // never invites: no "In season today", no "Plan a hunting trip here"; the TODAY line says the warning too.
      await step(p, "hikehunt", "Hiking and Hunting bug hunt: inside a town the spot card doesn't invite to hunt", async () => {
        await page.evaluate(() => { const d = document.querySelector("dialog[open]"); if (d) d.close(); window.tfLeaflet.setView([50.12, -122.95], 12); window.tfHunt.spot(50.12, -122.95); });
        await page.waitForFunction(() => /Shooting is often banned here/.test((document.getElementById("hnSpot") || {}).innerText || ""), null, { timeout: 20_000 });
        await page.waitForFunction(() => !!document.querySelector("#hnSpot .hn-zone"), null, { timeout: 8000 });
        await new Promise((r) => setTimeout(r, 1500));   // the trip button comes with the card's event
        const r = await page.evaluate(() => { const el = document.getElementById("hnSpot"), now = document.getElementById("hnNow"); return { card: el.innerText, now: now ? now.innerText : "" }; });
        const bad = [/In season today/.test(r.card) && "\"In season today\"", /Plan a hunting trip here/.test(r.card) && "\"Plan a hunting trip here\"", /In season:/.test(r.now) && "\"In season:\" on the top line"].filter(Boolean);
        if (bad.length) throw new Error(`a spot inside Whistler still shows ${bad.join(", ")}`);
      }, 300);
      // Q2: with no weather for the spot, Light and moon's times are on this phone's clock, and its title says so.
      await step(p, "hikehunt", "Hiking and Hunting bug hunt: with no weather, Light and moon names the phone's time zone", async () => {
        await page.evaluate(() => { const d = document.querySelector("dialog[open]"); if (d) d.close(); });
        const z = await page.evaluate(() => { const e = document.querySelector("#hnSky [data-phone-zone]"); return e ? e.textContent : ""; });
        if (!/^times on this phone's clock \(.+\)$/.test(z)) throw new Error(`Light and moon's title doesn't name the clock its times are on ("${z}")`);
      }, 300);
    } finally { await p.ctx.close().catch(() => {}); }
  }
}
