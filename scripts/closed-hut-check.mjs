// A hut listed as closed leads its card with that and its source, and never invites a night there, in Skiing and Hiking
// (rule 13, "Closed means closed"). Monthly hut check 2027-01-01: Ymir Backcountry Lodge, ordered closed in 2023, still
// read "Must be booked ahead · Sleeps 16" in Skiing and "16 beds · Fee charged · Must be booked" in Hiking, from the map's own
// tags, with "Plan a cabin trip here". A day lodge offered a night too, and Hiking left out the clubs' own rules.
// Called by scripts/phone-test.mjs with its own helpers. The huts are made up, in the files the page reads.
const HUTS = { checked: "2027-01-01",
  operators: [{ op: "^Test Day Club", src: "https://example.org/dayclub", tags: { "hut:overnight": "no", reservation: "no", "booking:note": "Warm-up cabin: no overnight stays." } },
    { op: "^Test Hut Club", src: "https://example.org/rules", tags: { reservation: "required", charge: "$25 a person a night" } }],
  huts: [
    { name: "Test Closed Lodge", lat: 50.0961, lon: -123.0123, kind: "alpine_hut", src: "https://example.org/closed", tags: { "hut:closed": "yes", "winter:closure": "Ordered closed in August 2023 (Test News)." } },
    { name: "Test Day Lodge", lat: 50.1061, lon: -123.0123, kind: "alpine_hut", src: "https://example.org/day", checked: "2026-12-01", tags: { "hut:overnight": "no", "booking:note": "A day lodge: no overnight stays." } },
    { name: "Test Club Hut", lat: 50.1161, lon: -123.0123, kind: "alpine_hut", src: "https://example.org/club", tags: { operator: "Test Hut Club", description: "A made-up hut." } },
  ] };
const MAP_TAGS = { fee: "yes", capacity: "16", reservation: "required", website: "https://example.org/stay", "reservation:website": "https://example.org/book" };
const ON_MAP = [...HUTS.huts, { name: "Test Warm-up Cabin", lat: 50.1111, lon: -123.0123 }]   // the last one is known only by its club's rule
  .map((h, i) => ({ id: "n910010" + i, name: h.name, lat: h.lat, lon: h.lon, tags: [MAP_TAGS, MAP_TAGS, { operator: "Test Hut Club" }, { operator: "Test Day Club", ...MAP_TAGS }][i] }));
const NIGHT = /Must be booked|Sleeps 16|16 beds|for staying overnight|spend the night|Plan a (cabin|hike) trip here|Sleep here/i;
const INVITE = /Must be booked|Book before you go|Booking needed|Sleeps 16|16 beds|Fee charged|a fee to use it|for staying overnight|Plan a (cabin|hike) trip here|Sleep here|example\.org\/stay/i;

export async function closedHutCheck({ phone, step, SITE, wait, SPORTS }) {
  const json = (r, body) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
  for (const sport of ["ski", "hike"].filter((s) => SPORTS.includes(s))) {
    const p = await phone(), { page } = p;
    try {
      await page.route("**/data/huts.json*", (r) => json(r, HUTS));
      await page.route("**/data/hike-places-wh.json*", (r) => json(r, { v: 1, builtAt: new Date().toISOString(), p: ON_MAP.map((h) => [h.id, "hut", h.lat, h.lon, h.name, h.tags]) }));
      await page.route("**/data/ski.json*", async (r) => {
        const d = await r.fetch().then((x) => x.json()).catch(() => ({ routes: [] }));
        d.huts = [...(d.huts || []), ...ON_MAP.map((h) => ({ ...h, kind: "alpine_hut" }))];
        return json(r, d);
      });
      await page.route("**/data/ski-home/index.json*", (r) => r.fulfill({ status: 404, body: "" }));   // the whole file instead of its squares
      await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
      if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(300);
      await page.keyboard.press("Escape").catch(() => {});
      await page.evaluate((s) => { const el = document.getElementById("sport"); el.value = s; el.dispatchEvent(new Event("change")); }, sport);
      await page.waitForFunction((s) => document.body.classList.contains("sport-" + s), sport, { timeout: 15_000 });
      // The card of hut i, once its facts are in (textContent: the sheet may be down, and innerText is then empty).
      const card = async (i, ready) => {
        const h = ON_MAP[i], box = sport === "ski" ? "skDetail" : "hkPlace";
        if (sport === "ski") {
          await page.waitForFunction(() => window.tfSki && window.tfSki.showHut, null, { timeout: 20_000 });
          await page.evaluate(([a, o]) => window.tfSki.showHut(a, o), [h.lat, h.lon]);
        } else {
          await page.evaluate(([a, o]) => { window.tfLeaflet.setView([a, o], 14); }, [h.lat, h.lon]);
          await page.waitForFunction((id) => window.tfHike && window.tfHike.trip && !!window.tfHike.trip.place(id), h.id, { timeout: 20_000 });
          await page.evaluate((id) => window.tfHike.trip.openPlace(id), h.id);
        }
        await page.waitForFunction(([b, n, re]) => { const t = (document.getElementById(b) || {}).textContent || ""; return t.includes(n) && new RegExp(re).test(t); }, [box, h.name, ready], { timeout: 10_000 })
          .catch(async () => { throw new Error(`${h.name}'s card never said "${ready}": ${(await page.evaluate((b) => ((document.getElementById(b) || {}).textContent || "nothing").replace(/\s+/g, " ").slice(0, 110), box))}`); });
        await wait(300);   // the trip button comes with the card's event
        return page.evaluate((b) => { const el = document.getElementById(b), c = el.querySelector(".sk-wbst.closed, .hk-warn.bad"); return { t: el.textContent, lead: c ? c.textContent : "", link: c && c.querySelector("a") ? c.querySelector("a").href : "", book: [...el.querySelectorAll("a")].map((a) => a.href).filter((u) => /example\.org\/(stay|book)/.test(u)).join(" ") }; }, box);
      };
      const name = sport === "ski" ? "Skiing" : "Hiking";
      await step(p, sport, `${name}: a hut listed as closed leads with it and its source, and never invites a night there`, async () => {
        const r = await card(0, "Listed as closed"), bad = r.t.match(INVITE);
        if (!/Ordered closed in August 2023/.test(r.lead) || r.link !== "https://example.org/closed") throw new Error(`the closure or its source is missing at the top ("${r.lead.slice(0, 60)}", ${r.link})`);
        if (bad) throw new Error(`a closed lodge's card still says "${bad[0]}"`);
        if (r.book) throw new Error(`a closed lodge's card still links to ${r.book}`);
        if (r.t.split("Ordered closed in August 2023").length !== 2) throw new Error("the closure shows twice on the card");
      }, 300);
      await step(p, sport, `${name}: a day lodge offers no night, and a club's rules show on its hut`, async () => {
        for (const i of [1, 3]) {
          const r = await card(i, "no overnight stays"), d = r.t.match(NIGHT);
          if (d || /\/book/.test(r.book)) throw new Error(`${ON_MAP[i].name}'s card still says "${d ? d[0] : r.book}"`);
        }
        await card(2, "\\$25 a person a night");
        // The trips list's places near the map: the club's hut, and none of the three with no night.
        if (sport === "hike") {
          await page.evaluate(() => window.tfHikeTrip.list());
          await page.waitForFunction(() => /Test Club Hut/.test((document.getElementById("tpNear") || {}).textContent || ""), null, { timeout: 8000 });
          const l = (await page.evaluate(() => document.getElementById("tpNear").textContent)).match(/Test (Closed Lodge|Day Lodge|Warm-up Cabin)/);
          if (l) throw new Error(`the trips list still offers ${l[0]}`);
        }
      }, 300);
    } finally { await p.ctx.close().catch(() => {}); }
  }
}
