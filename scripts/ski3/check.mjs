// Skiing bug hunt, third pass (2027-01-01), and alex's own recording of the cabin trip that night (K1 to K10).
// Called by scripts/phone-test.mjs with its own helpers: ski3Check({ phone, step, SITE, wait, SPORTS }).
// Each step failed before its fix. Everything the steps need is made up or comes from the files of the site: no network.
const json = (r, body, status = 200) => r.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
const fail = (bad) => { if (bad.length) throw new Error(bad.join(" · ").slice(0, 400)); };
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const trip = (id, name, n, o) => ({ id, name, date: day(n), nights: 1, people: 4, lines: [], at: 1, ed: 1, ...o });
const sq = (lat, lon, d) => [[[lon - d, lat - d], [lon + d, lat - d], [lon + d, lat + d], [lon - d, lat + d], [lon - d, lat - d]]];

export async function ski3Check({ phone, step, SITE, wait, SPORTS }) {
  if (!SPORTS.includes("ski")) return;
  const S = "ski3";
  const open = async (ls = {}, before) => {
    const p = await phone(), { page } = p;
    await page.addInitScript((x) => { try { if (sessionStorage.getItem("ski3")) return; sessionStorage.setItem("ski3", "1"); const d = { "tf:sport": '"ski"', "tf:termsOk": JSON.stringify({ v: 99, at: Date.now() }), "tf:welcomed": "true", "tf:on3d": "false", "tf:lang": "en", ...x }; for (const k in d) localStorage.setItem(k, d[k]); } catch {} }, ls);
    if (before) await before(page);
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForFunction(() => document.body.classList.contains("sport-ski") && window.tfSki && window.tfSki.trip && window.tfLeaflet, null, { timeout: 30_000 });
    if (await page.locator("dialog.tf-terms [data-terms=ok]").isVisible().catch(() => false)) await page.locator("dialog.tf-terms [data-terms=ok]").click();
    return p;
  };
  const text = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].map((e) => e.textContent).join(" ").replace(/\s+/g, " ").trim(), sel);
  const until = (page, fn, arg, what, ms = 15_000) => page.waitForFunction(fn, arg, { timeout: ms }).catch(() => { throw new Error(what); });
  const kept = (page, k) => page.evaluate((x) => JSON.parse(localStorage.getItem("tf:" + x) || "null"), k);

  // ---------- cabin trips (alex's recording), a planned tour, Ask ----------
  {
    const trips = [trip("old", "Older", -60), trip("later", "Later", 9), trip("soon", "Sooner", 2, { group: [{ k: "g1", n: "Ann" }, { k: "g2", n: "Bob" }], costs: [{ k: "c1", label: "Food", amt: 150, by: "Ann" }, { k: "c2", label: "Gas", amt: 100, by: "" }] }), trip("past", "Last week", -7)];
    // A tour kept from earlier today, its last leg a line that is part of it ({ via }), with a way already found.
    const C = [50.0598, -122.9268], via = [[50.0665, -122.9312], [50.064, -122.9301], [50.062, -122.9281], C];
    const pts = [[50.0712, -122.9405], [50.0665, -122.9312], [...C, { name: "Test line", via }]], line = [pts[0], ...via];
    const way = { key: "", level: "balanced", line, from: "pts", park: "", at: Date.now(), alts: [], safe: [], straight: { total: 2000, steep: 0 }, stats: { total: 2000, ok: 2000, mid: 0, steep: 0, hit: 0, maxDeg: 12, sec: 1800, steepSec: 0 }, weigh: { s30: 4, s35: 9, side35: 13 },
      legs: [{ m: 2000, up: 10, down: 90, steep: 0, straight: { total: 2000, steep: 0 }, steps: [{ kind: "off", name: "", m: 2000, up: 10, down: 90, worst: "ok", hzM: 0, safeWorst: "ok", maxDeg: 12, at: pts[0], mid: via[1] }] }], runs: [{ cls: "ok", m: 2000, at0: 0, at1: 2000, pts: line, mid: via[1], maxDeg: 12, band: 1, asp: 0, hit: false, src: null }], av: { r: {}, mask: {}, bands: { lo: 1500, hi: 1900 }, title: "", probs: [] } };
    const KEY_OF = JSON.stringify(pts.map((q) => (q[2] ? q : [q[0], q[1]])));
    const p = await open({ "tf:skiTrips": JSON.stringify(trips), "tf:skiPlan": JSON.stringify(pts), "tf:skiSafe": "true", "tf:skiPlanPath": JSON.stringify({ ...way, key: KEY_OF }) }), { page } = p;
    try {
      const list = async () => { await until(page, () => document.getElementById("skTripBtn"), null, "no Cabin trips button"); await page.evaluate(() => { const b = document.getElementById("skTripBtn"), c = document.getElementById("skTrip"); if (!c.querySelector("[data-newtrip]")) { if (!c.hidden) c.querySelector(".sk-x").click(); b.click(); } }); await until(page, () => document.querySelector("#skTrip [data-newtrip]"), null, "the trips list didn't open"); };
      await step(p, S, "Cabin trips: the ones ahead first, soonest on top, past ones after", async () => {
        await list();
        const r = await page.evaluate(() => { const c = document.getElementById("skTrip"); return { names: [...c.querySelectorAll("[data-trip] span")].map((x) => x.textContent.trim()), past: !!c.querySelector(".tp-past") }; });
        if (r.names.join() !== "Sooner,Later,Last week,Older" || !r.past) throw new Error(`the list reads ${r.names.join(", ") || "nothing"}`);
      }, 300);
      await step(p, S, "Cabin trips: a new trip left empty is not kept, a named one is", async () => {
        const was = (await kept(page, "skiTrips")).filter(Boolean).length;
        await page.evaluate(() => document.querySelector("#skTrip [data-newtrip]").click()); await wait(400);
        await page.evaluate(() => document.querySelector("#skTrip .sk-x").click()); await wait(200);
        const now = (await kept(page, "skiTrips")).filter(Boolean).length;
        await list();
        await page.evaluate(() => document.querySelector("#skTrip [data-newtrip]").click()); await wait(400);
        await page.evaluate(() => { const i = document.querySelector('#skTrip [data-set="name"]'); i.value = "Real trip"; i.dispatchEvent(new Event("input", { bubbles: true })); i.dispatchEvent(new Event("change", { bubbles: true })); document.querySelector("#skTrip .sk-x").click(); }); await wait(200);
        const end = (await kept(page, "skiTrips")).filter(Boolean);
        fail([now !== was && `an empty trip stayed in the list (${was} trips, then ${now})`, !end.some((t) => t.name === "Real trip") && "the trip with a name was dropped"].filter(Boolean));
      }, 300);
      await step(p, S, "Cabin trip: who pays whom leaves out a cost nobody paid, and the group says how many are named", async () => {
        await list();
        await page.evaluate(() => document.querySelector('#skTrip [data-trip="soon"]').click());
        await until(page, () => document.querySelector("#skTrip .tp-pay li"), null, "no who pays whom");
        const r = await page.evaluate(() => ({ pay: document.querySelector("#skTrip .tp-pay").textContent.replace(/\s+/g, " "), grp: document.querySelector("#skTrip .tp-grp summary").textContent, who: document.querySelector('#skTrip [data-pl="who"]').value }));
        fail([!/Bob.*Ann.*\$75\b/.test(r.pay) && `Ann paid $150 for two and the card says "${r.pay}"`, !/2 of 4 people named/.test(r.grp) && `the group says "${r.grp}"`, r.who !== "Ann, Bob" && `who's going starts as "${r.who}"`].filter(Boolean));
      }, 300);
      await step(p, S, "Cabin trip: a finger resting on the packing list's handle moves nothing, a drag does, and ✕ can be undone", async () => {
        await page.evaluate(() => { const d = document.querySelector("#skTrip .tp-pack:not(.tp-grp)"); d.open = true; });
        await page.evaluate(() => window.tfSnapTo && window.tfSnapTo("half")); await wait(600);
        const r = await page.evaluate(async () => {
          const W = (ms) => new Promise((ok) => setTimeout(ok, ms)), names = () => [...document.querySelectorAll("#skTrip .tp-pkrow")].map((l) => l.textContent.replace(/\s+/g, " ").trim().slice(0, 30));
          const grips = [...document.querySelectorAll("#skTrip .tp-pack:not(.tp-grp) .tf-grip")];
          let sc = grips[0].parentElement; while (sc && !(sc.scrollHeight > sc.clientHeight + 5 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
          sc = sc || document.scrollingElement;
          const box = sc === document.scrollingElement ? { bottom: innerHeight } : sc.getBoundingClientRect(), g = grips[3];
          sc.scrollTop += g.getBoundingClientRect().top - (box.bottom - 30); await W(200);
          const at = g.getBoundingClientRect(), x = at.left + 8, y = at.top + 8, was = names().join("|"), top = sc.scrollTop;
          const fire = (t, yy) => (t === "pointerdown" ? g : window).dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 7, clientX: x, clientY: yy, button: 0, isPrimary: true }));
          const all = (t, yy) => { fire(t, yy); };
          all("pointerdown", y); await W(500);
          const still = names().join("|") === was && Math.abs(sc.scrollTop - top) < 3;
          g.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 7, clientX: x, clientY: y })); await W(450);   // (the handle takes the tap at the end of a hold for 350 ms)
          // A real drag, in the middle of the panel: two items down.
          const h = grips[1], li = h.closest(".tp-pkrow"), step2 = grips[3].getBoundingClientRect().top - h.getBoundingClientRect().top;
          sc.scrollTop += h.getBoundingClientRect().top - (box.bottom - 260); await W(150);
          const hy = h.getBoundingClientRect().top + 8, name = li.textContent, send = (t, yy) => h.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 8, clientX: x, clientY: yy, button: 0, isPrimary: true }));
          send("pointerdown", hy); for (let k = 1; k <= 6; k++) { send("pointermove", hy + (step2 * k) / 6 + 6); await W(20); } send("pointerup", hy + step2 + 6); await W(450);
          const at2 = [...document.querySelectorAll("#skTrip .tp-pkrow")].findIndex((l) => l.textContent === name);
          return { at2, still, edge: box.bottom - y };
        });
        if (!r.still) throw new Error(`a finger held still on ☰ ${Math.round(r.edge)} px above the panel's edge scrolled the list and moved the item`);
        if (r.at2 < 2) throw new Error(`a real drag two items down left the item at place ${r.at2 + 1}`);
        await until(page, () => window.tfToast, null, "no messages on this page");
        const before = await page.evaluate(() => document.querySelectorAll("#skTrip [data-pkrm]").length);
        await page.evaluate(() => document.querySelector("#skTrip [data-pkrm]").click()); await wait(200);
        const mid = await page.evaluate(() => ({ n: document.querySelectorAll("#skTrip [data-pkrm]").length, undo: !!document.querySelector("#tfToast .tp-undo") }));
        if (!mid.undo) throw new Error("✕ took an item off with no way back");
        // An item added before the tap on Undo stays (code review 2027-01-02).
        await page.evaluate(() => { const f = document.querySelector("#skTrip form[data-pkadd]"), i = f.querySelector("input"); i.value = "Test camera"; i.dispatchEvent(new Event("input", { bubbles: true })); f.requestSubmit(); }); await wait(150);
        await page.evaluate(() => document.querySelector("#tfToast .tp-undo").click()); await wait(200);
        const end = await page.evaluate(() => ({ n: document.querySelectorAll("#skTrip [data-pkrm]").length, hide: (JSON.parse(localStorage.getItem("tf:tripPack") || "{}").hide || []).length }));
        if (mid.n !== before - 1 || end.n !== before + 1 || end.hide) throw new Error(`the list went from ${before} to ${mid.n} items, then ${end.n} after Undo (${end.hide} still hidden on the next trips)`);
      }, 300);
      await step(p, S, "Cabin trips: past 40, the oldest trip that is over goes and the message names it", async () => {
        const many = [trip("ahead", "Booked in spring", 90), ...Array.from({ length: 38 }, (_, i) => trip("t" + i, "Trip " + i, -10 - i)), trip("first", "Very old", -400)];
        await page.evaluate((l) => { document.querySelector("#skTrip .sk-x").click(); localStorage.setItem("tf:skiTrips", JSON.stringify(l)); window.__said = []; const t = window.tfToast; window.tfToast = Object.assign((m) => { window.__said.push(m); return t(m); }, t); }, many);
        await list();
        await page.evaluate(() => document.querySelector("#skTrip [data-newtrip]").click()); await wait(400);
        const l = await kept(page, "skiTrips"), said = await page.evaluate(() => window.__said.join(" / "));
        await page.evaluate(() => { document.querySelector("#skTrip .sk-x").click(); localStorage.removeItem("tf:skiTrips"); });
        fail([!l.some((t) => t.id === "ahead") && "a trip still ahead was dropped", l.length !== 40 && `${l.length} trips kept`, l.some((t) => t.id === "first") && "the oldest past trip stayed", !/Very old/.test(said) && `the message says "${said}"`].filter(Boolean));
      }, 300);
      await step(p, S, "Planned tour: Reverse keeps a line that is part of it", async () => {
        await until(page, () => document.getElementById("skSafeRev"), null, "the kept tour's card has no Reverse button");
        await page.evaluate(() => document.getElementById("skSafeRev").click()); await wait(200);
        const turned = await page.evaluate(() => window.tfSki.trip.planPts()), v = turned[1] && turned[1][2] && turned[1][2].via;
        if (!v || v.length !== 4 || Math.abs(v[0][0] - C[0]) > 1e-6) throw new Error(`turned round, the line in the tour ${v ? "starts at the wrong end" : "is gone"}`);
      }, 300);
      await step(p, S, "Ask: \"skiing for beginners\" is a search for easy ground, not a tour plan, and a place keeps its accents", async () => {
        const r = await page.evaluate(() => ({ b: window.tfAsk.parse("skiing for beginners near Whistler"), s: window.tfAsk.parse("begin at Blackcomb, then the glacier"), m: window.tfAsk.parse("touring near Château-Richer") }));
        fail([!(r.b.levels || []).includes("green") && `beginners isn't read as easy (${JSON.stringify(r.b.levels)})`, r.b.plan && "beginners is read as a plan", !/Château-Richer/.test(JSON.stringify(r.m)) && `the place is read as ${JSON.stringify(r.m.place || r.m.near || "")}`].filter(Boolean));
      }, 300);
    } finally { await p.ctx.close().catch(() => {}); }
  }

  // ---------- closed places lead their cards (rule 13) ----------
  {
    const WB = "https://services3.arcgis.com/XthfLqjm6BwtGUpE/", NOW = Date.now();
    let wbDown = false;
    const p = await open({ "tf:skiTrips": JSON.stringify([null, { id: "x" }, trip("ok", "Good trip", 5)]) }, async (page) => {
      await page.route(WB + "**", (r) => {
        if (wbDown) return json(r, {}, 500);
        const u = r.request().url(), f = /WB_Zones/.test(u) ? [{ type: "Feature", geometry: { type: "Polygon", coordinates: sq(50.0585, -122.9405, 0.004) }, properties: { Name: "Test Bowl", mountain: "Whistler", status: 3, Timestamp: NOW } }]
          : /Backcountry_Access/.test(u) ? [{ type: "Feature", geometry: { type: "LineString", coordinates: [[-122.95, 50.06], [-122.94, 50.05]] }, properties: { Name: "South Route", mountain: "Whistler", status: 1, Timestamp: Date.parse("2024-04-02T18:00:00Z") } }] : [];
        return json(r, { type: "FeatureCollection", features: f });
      });
      await page.route(/functions\/v1\/super-service\?up=sutton/, (r) => json(r, { up: { sutton: { noDate: true, t: new Date().toISOString(), routes: [{ n: "Test route", s: "open" }] } } }));
    }), { page } = p;
    try {
      await step(p, S, "Cabin trips: a broken entry in the saved list (a bad sync) doesn't take the trips down", async () => {
        await until(page, () => document.getElementById("skTripBtn"), null, "no Cabin trips button");
        await page.evaluate(() => document.getElementById("skTripBtn").click());
        await until(page, () => [...document.querySelectorAll("#skTrip [data-trip]")].map((x) => x.dataset.trip).join() === "ok", null, "the trips list doesn't open", 4000);
        await page.evaluate(() => document.querySelector("#skTrip .sk-x").click());
      }, 300);
      await step(p, S, "This spot and a tour in a closed water supply area lead with it and its source", async () => {
        await until(page, () => window.tfSledZones, null, "sled-zones.js didn't load");
        await page.evaluate(() => { window.tfLeaflet.setView([49.47, -123.1], 12, { animate: false }); window.tfSkiSpot(49.47, -123.1); });
        await until(page, () => /closed water supply area/.test((document.getElementById("skSpot") || {}).textContent || ""), null, "a spot in the Capilano watershed never says it is closed to the public");
        const s = await page.evaluate(() => { const c = document.getElementById("skSpot"), w = c.querySelector(".sz-water"), acts = [...c.querySelectorAll("button")].filter((b) => /Plan a tour|exposed way/i.test(b.textContent) && b.offsetParent); return { t: w.textContent.replace(/\s+/g, " "), a: !!w.querySelector('a[href*="metrovancouver.org"]'), acts: acts.map((b) => b.textContent.trim()), twice: (c.textContent.match(/Capilano/g) || []).length }; });
        fail([!/Metro Vancouver/.test(s.t) && "the box doesn't name Metro Vancouver", !s.a && "no link to Metro Vancouver", s.acts.length && `the card still offers ${s.acts.join(", ")}`, s.twice > 1 && "the watershed is named twice"].filter(Boolean));
        const other = await page.evaluate(() => window.tfSledZones.waterSlot("spot", [[[50.06, -122.95]]]));
        if (other) throw new Error("a spot in Whistler gets the water supply box too");
      }, 300);
      await step(p, S, "A run through a zone closed today leads its card with it, and the list below leaves that zone out", async () => {
        await until(page, () => window.tfUphill && window.tfUphill.routeSt, null, "uphill.js didn't load");
        await page.evaluate(() => { window.tfLeaflet.setView([50.06, -122.94], 13, { animate: false }); const r = window.tfSki.trip.route([[50.0625, -122.9405], [50.0585, -122.9405], [50.0545, -122.9405]], "Test run"); r.type = "offpiste"; window.tfSki.trip.select(r); });
        await until(page, () => /Goes through closed areas/.test((document.getElementById("uhRunLead") || {}).textContent || ""), null, "the run's card never says it goes through a closed area");
        const r = await page.evaluate(() => ({ lead: document.getElementById("uhRunLead").textContent, list: (document.getElementById("uhRunClosed") || {}).textContent || "", first: [...document.querySelectorAll("#uhRunLead, #uhRunClosed, #lfRunSt")].map((x) => x.id)[0] }));
        fail([!/Test Bowl/.test(r.lead) && "the zone isn't named", /Test Bowl/.test(r.list) && "the zone is named again in the list under it", r.first !== "uhRunLead" && `${r.first} comes before it`].filter(Boolean));
        // A run mapped in pieces, the closed area over its second one (code review 2027-01-02).
        const two = await page.evaluate(() => { const one = [[50.08, -122.95], [50.081, -122.95]]; window.dispatchEvent(new CustomEvent("tf:ski-select", { detail: { item: { type: "resort", lines: [one] }, lines: [one, [[50.0625, -122.9405], [50.0545, -122.9405]]] } })); return (document.getElementById("uhRunLead") || {}).textContent || ""; });
        if (!/Test Bowl/.test(two)) throw new Error("a run mapped in pieces only has its first piece checked");
      }, 300);
      await step(p, S, "An uphill route's status set two winters ago isn't shown as today's", async () => {
        const st = await page.evaluate(() => window.tfUphill.routeSt("wb", "South Route"));
        if (!st || !st.old) throw new Error(`the card would say ${st ? st.label : "nothing"} for a status set in April 2024`);
      }, 100);
      await step(p, S, "A resort's map that doesn't answer is said once: on the tour's card while it shows, on the run's again after", async () => {
        wbDown = true;
        const tap = () => page.evaluate(() => { const r = window.tfSki.trip.route([[50.0625, -122.9405], [50.0545, -122.9405]], "Test line"); r.type = "freeride"; window.tfSki.trip.select(r); });
        await tap(); await page.evaluate(() => { window.tfUphill.poll(); });
        const MISS = "didn't answer for all its closed areas", at = (sel) => text(page, sel).then((t) => t.includes(MISS));
        const says = (sel, want, what) => until(page, ([q, m, w]) => [...document.querySelectorAll(q)].some((e) => e.textContent.includes(m)) === w, [sel, MISS, want], what, 6000);
        await says("#uhRunLead", true, "the run's card doesn't say the resort's map didn't answer");
        await page.evaluate(() => window.tfSki.trip.planSet([[50.07, -122.95], [50.0665, -122.945]]));
        await page.locator("#tfRisk [data-rk=ok]").click({ timeout: 2000 }).catch(() => {});   // (the tour agreement, when it asks)
        await says("#skPlan:not([hidden]) .uh-tour", true, "the tour's card doesn't say the resort's map didn't answer");
        await tap(); await wait(100);   // (making a tour closes the line's card: tapped again, as both cards then show)
        if (!(await page.evaluate(() => !document.getElementById("skDetail").hidden))) throw new Error("the line's card didn't open beside the tour's");
        if (await at("#uhRunLead")) throw new Error("the tour's card and the run's card both say it");
        await page.evaluate(() => { window.confirm = () => true; document.getElementById("skPlanClear").click(); });
        await until(page, () => document.getElementById("skPlan").hidden, null, "the tour's card stays with no tour", 4000);
        await says("#uhRunLead", true, "with the tour gone, the run's card no longer says its closed areas weren't all read");
      }, 200);
      await step(p, S, "Uphill pin: a status read on a resort's own page says so", async () => {
        await page.evaluate(() => window.tfLeaflet.setView([45.104, -72.564], 12, { animate: false }));
        await page.evaluate(() => window.tfUphill.poll());
        const t = () => page.evaluate(() => { const o = []; window.tfLeaflet.eachLayer((l) => { const tip = l.getTooltip && l.getTooltip(), c = tip && String(tip.getContent()); if (c && / uphill: /.test(c)) o.push(c); }); return o.join("|"); });
        let got = ""; for (let i = 0; i < 40 && !got; i++) { got = await t(); if (!got) await wait(100); }
        if (got !== "Mont Sutton uphill: Open (on its page)") throw new Error(`the pin says "${got}"`);
      }, 200);
      await step(p, S, "Tonquin Valley in its winter closure leads with it, without the way in", async () => {
        await page.clock.setFixedTime(new Date("2027-01-15T19:00:00Z"));
        await page.evaluate(() => { window.tfSkiLoadJs && window.tfSkiLoadJs("ski-areas"); });
        await until(page, () => window.tfSkiAreas, null, "ski-areas.js didn't load");
        await page.evaluate(() => window.tfSkiAreas.open("tonquin"));
        await until(page, () => document.querySelector("dialog.sa-dlg[open] h2"), null, "the area's card didn't open");
        const r = await page.evaluate(() => { const d = document.querySelector("dialog.sa-dlg[open]"), s = d.querySelector(".sa-shut"); return { s: s ? s.textContent : "", h: [...d.querySelectorAll("h3")].map((x) => x.textContent), a: !!(s && s.querySelector('a[href*="parks.canada.ca"]')) }; });
        fail([!/Closed now/.test(r.s) && "no closure at the top", !r.a && "no link to Parks Canada", r.h.some((h) => /Getting there|Huts/.test(h)) && `the card still has ${r.h.join(", ")}`].filter(Boolean));
        await page.evaluate(() => document.querySelector("dialog.sa-dlg[open]").close());
      }, 300);
      await step(p, S, "A hut closed for now is listed as closed only on its dates", async () => {
        const r = await page.evaluate(() => { const f = window.tfHiddenPlace.shutHuts; if (!f) return null; const h = (o) => f([{ name: "x", src: "a", tags: { "hut:shut": "why", ...o } }])[0]; return [h({ "hut:shut:until": "2027-07-01" }), h({ "hut:shut:until": "2026-12-01" }), h({ "hut:shut:from": "11-01", "hut:shut:to": "05-15", "hut:shut:src": "b" }), h({ "hut:shut:from": "06-01", "hut:shut:to": "09-01" })].map((x) => `${x.tags["hut:closed"] || "-"}${x.src}`).join(" "); });
        if (r !== "yesa -a yesb -a") throw new Error(r ? `closed and not closed on the wrong days (${r})` : "the R.C. Hind Hut, closed until July 2027, still asks to be booked");
      }, 100);
    } finally { await p.ctx.close().catch(() => {}); }
  }

  // ---------- a resort's page with no time on it, and files that fail ----------
  {
    let down = true, now = "", gond = "open"; const asks = { slack: 0, snow: 0, rogers: 0 };
    const p = await open({}, async (page) => {
      await page.route(/\/functions\/v1\/super-service\?r=/, (r) => { const t = now || new Date().toISOString();
        return json(r, { resorts: { norquay: { src: "html", t, noDate: true, lifts: [{ n: "Cascade Chair", s: "open" }] }, s2sg: { src: "html", t, noDate: true, lifts: [{ n: "Sea to Sky Gondola", s: gond, ski: "Skis and boards can go up today.", skiOk: true }] } } }); });
      await page.route("**/data/slackcountry.json*", (r) => { asks.slack++; return down ? r.abort() : r.continue(); });
      await page.route("**/data/snow-stations.json*", (r) => { asks.snow++; return down ? r.abort() : json(r, { updated: new Date().toISOString(), stations: [] }); });
    }), { page } = p;
    try {
      const card = async (id, name, at) => { await page.evaluate(() => { const d = document.querySelector("dialog[open]"); if (d) d.close(); }); now = at; await page.clock.setFixedTime(new Date(at)); await page.evaluate((i) => window.tfLifts.refresh(i), id); await page.evaluate((n) => window.tfLifts.open(n), name);
        await until(page, () => { const d = document.querySelector("dialog.lf-dlg[open]"); return d && !/Getting the live status/.test(d.textContent); }, null, `${name}'s card didn't open`); await wait(200); return text(page, "dialog.lf-dlg[open]"); };
      await step(p, S, "Lift card: a page with no time on it isn't \"Open\" late in the evening, and is in the day", async () => {
        await until(page, () => window.tfLifts && window.tfLifts.refresh, null, "lifts.js didn't load");
        const night = await card("norquay", "Cascade", "2027-01-16T05:45:00Z"), noon = await card("norquay", "Cascade", "2027-01-16T19:00:00Z");   // 10:45 pm and noon in Banff
        fail([!/The resort's page says/.test(night) && `at 10:45 pm the card reads "${night.slice(0, 90)}"`, /The resort's page says/.test(noon) && "at noon it isn't shown as today's"].filter(Boolean));
      }, 300);
      await step(p, S, "Gondola card: before the morning update its page is never \"skis can go up today\"", async () => {
        gond = "closed";
        const shut = await card("s2sg", "Sea to Sky Gondola", "2027-01-16T15:30:00Z");
        gond = "open";
        const early = await card("s2sg", "Sea to Sky Gondola", "2027-01-16T15:30:00Z"), day1 = await card("s2sg", "Sea to Sky Gondola", "2027-01-16T19:00:00Z");   // 8:30 am and noon in Squamish
        fail([!/may still be yesterday's/.test(shut) && "a closed page read early doesn't say it may be yesterday's", !/Closed today/.test(shut) && "a page that says closed is shown as open from the timetable", /Opens again/.test(shut) && "a day's closure gets a reopening date from the timetable", /✓ Skis and boards/.test(early) && "at 8:30 am yesterday's page gives the green tick", !/may still be yesterday's/.test(early) && `at 8:30 am it doesn't say the page may be yesterday's ("${early.slice(0, 120)}")`, /✓ Skis and boards/.test(day1) && "a page with no date gives the green tick"].filter(Boolean));
        await page.evaluate(() => document.querySelector("dialog[open]").close());
      }, 300);
      await step(p, S, "Slackcountry and snow stations: a file that fails is asked again 15 s apart, not at once for ever or never", async () => {
        await page.evaluate(() => window.tfSkiLoadJs && window.tfSkiLoadJs("slackcountry"));
        await until(page, () => window.tfSlack, null, "slackcountry.js didn't load");
        await page.evaluate(() => { const b = [...document.querySelectorAll("#layersMenu button, .lm-ski button")].find((x) => /Slackcountry/i.test(x.textContent)); if (b && b.getAttribute("aria-pressed") !== "true") b.click(); });
        const n0 = asks.slack; await wait(1500);
        const n = asks.slack - n0;
        if (!asks.slack) throw new Error("the slackcountry file was never asked for");
        if (n > 3) throw new Error(`the slackcountry file was asked for ${n} times in 1.5 s`);
        await page.evaluate(() => window.tfSki.trip.nearSnow(50.06, -122.95)); await wait(400);
        down = false; const s0 = asks.snow;
        await page.clock.setFixedTime(new Date("2027-01-16T19:01:00Z"));
        await page.evaluate(() => { window.tfSki.trip.nearSnow(50.06, -122.95); }); await wait(500);
        if (!s0) throw new Error("the snow stations were never asked for");
        if (asks.snow === s0) throw new Error("after one failed read the snow stations are never asked for again");
      }, 300);
    } finally { await p.ctx.close().catch(() => {}); }
  }
}
