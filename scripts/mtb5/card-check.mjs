// MTB bug hunt pass 5 (2026-12-18), the trail card and trail links: the checks that need the real page.
// Called by scripts/phone-test.mjs with its own helpers: pass5CardCheck({ phone, step, SITE, wait, SPORTS, ... }).
// The trails here are made up (ids 9000001 and up, in the Whistler zone's files, which are stubbed): the zone's
// all-trails list (data/mtb-wh.json), its name list (data/names-wh.json) and OpenStreetMap's answers for each way.
// The plain-logic half (the Canada name index, the zone boxes) is scripts/mtb5/card.test.mjs (node, no browser).

// The files the data jobs build that an MTB page reads (the site-data and canada-data branches, not in the repository).
export const BUILT = /^\/(ca\/|data\/((mtb|names|trails|roads|heights|alpine|unmapped)-[a-z0-9]+\.json|access-(?!lifts\.)[a-z0-9]+\.json|(closures|motor-closures|new-trails|community|directions|road-splits|loam-now|loam-tune|fires|fires-ca|coverage)\.json|(ratings|official)\/))/;
const line = (lat, lon) => [lat, lon, lat + 0.001, lon + 0.002, lat + 0.002, lon + 0.003, lat + 0.003, lon + 0.005];
const mid = (g) => [g[2], g[3]];
// What the nightly jobs hold. tf: tags are theirs; OpenStreetMap's answer leaves them (and a kept name) out.
const WAYS = {
  9000001: { g: line(50.130, -122.990), tags: { highway: "path", name: "Lift Line Test", "tf:lift": "Test Resort", "tf:lift-why": "runs a lift-served bike park in summer" } },
  9000002: { g: line(50.136, -122.990), tags: { highway: "path", name: "New Name Test", "mtb:scale:imba": "2", "tf:was": "Old Name Test" } },
  9000004: { g: line(50.142, -122.990), tags: { highway: "path", name: "Real Flow Test", "mtb:scale:imba": "1" } },
  9000007: { g: line(50.148, -122.990), tags: { highway: "path", name: "Area Path Test", sac_scale: "hiking", "tf:area": "Test Area" } },
};
// Only in the name list: a path whose name the map lost (kept), and a walkers' and skiers' path with no bike tag.
const NAMED = {
  9000003: { g: line(50.154, -122.990), tags: { highway: "path", name: "Kept Name Test", "tf:kept": "yes" } },
  9000005: { g: line(50.160, -122.990), tags: { highway: "path", name: "Walkers Pass Test", "piste:type": "skitour", "piste:grooming": "backcountry" } },
};
const ALL = { ...WAYS, ...NAMED };
const builtAt = new Date().toISOString();
const MTB_FILE = { v: 1, builtAt, ways: WAYS, routes: {} };
const NAMES_FILE = { v: 1, builtAt, items: Object.entries(ALL).map(([id, w]) => ({ t: "w", id: +id, c: mid(w.g), tags: w.tags })) };
// The zone's forest roads: one made-up road past the start of every trail above, so a card's Shuttle access has one
// road line and one "no mapped forest road" line whatever the real roads file holds.
const ROADS_FILE = { v: 1, builtAt, ften: [], osm: { 9100001: { tags: { highway: "track", name: "Test Forest Road", surface: "gravel" }, g: [50.128, -122.990, 50.145, -122.990, 50.162, -122.990] } } };
const liveTags = (t) => Object.fromEntries(Object.entries(t).filter(([k]) => !k.startsWith("tf:") && !(k === "name" && t["tf:kept"])));

// The weather answer for any number of spots (Open-Meteo's shape): damp soil, no snow, no frost.
function wxFix(url) {
  const d0 = Date.now() - 2 * 864e5, days = Array.from({ length: 7 }, (_, i) => new Date(d0 + i * 864e5).toISOString().slice(0, 10));
  const hrs = days.flatMap((d) => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, "0")}:00`)), n = (k, v) => Array(k).fill(v), H = hrs.length;
  const k = (new URL(url).searchParams.get("latitude") || "").split(",").length;
  const one = { latitude: 50.1, longitude: -123, elevation: 700, utc_offset_seconds: -28800, timezone: "America/Vancouver",
    current: { time: hrs[24 * 2 + 10], temperature_2m: 12, apparent_temperature: 10, precipitation: 0, weather_code: 3, wind_speed_10m: 5, wind_gusts_10m: 10, is_day: 1 },
    daily: { time: days, weather_code: n(7, 3), temperature_2m_max: n(7, 14), temperature_2m_min: n(7, 6), precipitation_sum: n(7, 1), precipitation_probability_max: n(7, 40) },
    hourly: { time: hrs, precipitation: n(H, 0), soil_moisture_0_to_1cm: n(H, 0.3), soil_moisture_1_to_3cm: n(H, 0.3), soil_moisture_3_to_9cm: n(H, 0.3), soil_moisture_0_to_10cm: n(H, 0.3), snow_depth: n(H, 0),
      soil_temperature_0cm: n(H, 8), soil_temperature_0_to_10cm: n(H, 8), temperature_2m: n(H, 10), freezing_level_height: n(H, 2500) } };
  return k > 1 ? Array(k).fill(one) : one;
}

export async function pass5CardCheck(h) {
  const { phone, step, SITE, wait, SPORTS } = h;
  if (!SPORTS.includes("mtb")) return;
  const json = (r, body, status = 200) => r.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
  // opts.wx: the weather answers (else no weather, as in the rest of the phone test), a function changes each answer first; opts.sport: the sport saved on the device; opts.v1: () => ISO time each way was first mapped; opts.slowZone: ms the
  // zone's all-trails list takes to arrive (a cold link: the card comes first).
  async function open(opts = {}) {
    const p = await phone(), { page } = p;
    // Nothing here may depend on what the data jobs hold today (they rebuild every few hours, and with new rules after a
    // change): every built file of the MTB map answers "not there" unless a line below gives this check's own copy. So a
    // real closure, new trail, rating or neighbouring zone can never land on the made-up trails (code review 2026-12-18).
    // Files kept in the repository (riding areas, lift parks, trail facts, loam soil) are the checkout's own.
    await page.route((u) => /localhost|127\.0\.0\.1/.test(u.hostname) && BUILT.test(u.pathname), (r) => json(r, {}, 404));
    await page.route("**/data/mtb-wh.json*", async (r) => { if (opts.slowZone) await wait(opts.slowZone); await json(r, MTB_FILE); });
    await page.route("**/data/names-wh.json*", (r) => json(r, NAMES_FILE));
    await page.route("**/data/roads-wh.json*", (r) => json(r, ROADS_FILE));
    if (opts.wx) await page.route(/api\.open-meteo\.com/, (r) => { const f = wxFix(r.request().url()); if (typeof opts.wx === "function") opts.wx(Array.isArray(f) ? f[0] : f); return json(r, f); });
    await page.route(/api\.openstreetmap\.org\/api\/0\.6\//, (r) => {
      const u = new URL(r.request().url());
      let m = u.pathname.match(/\/way\/(\d+)\/full\.json$/);
      if (m && ALL[m[1]]) {
        const id = +m[1], w = ALL[id], els = [], nodes = [];
        for (let i = 0; i < w.g.length; i += 2) { nodes.push(id * 100 + i); els.push({ type: "node", id: id * 100 + i, lat: w.g[i], lon: w.g[i + 1] }); }
        els.push({ type: "way", id, nodes, tags: liveTags(w.tags), version: 3, timestamp: "2024-05-01T00:00:00Z", user: "mapper", changeset: 1 });
        return json(r, { elements: els });
      }
      if (u.pathname.endsWith("/ways") && opts.v1) {
        const ids = (u.searchParams.get("ways") || "").split(",").map((x) => parseInt(x, 10));
        return r.fulfill({ contentType: "application/xml", headers: { "access-control-allow-origin": "*" },
          body: `<osm>${ids.map((id) => `<way id="${id}" version="1" timestamp="${opts.v1()}" user="mapper" changeset="2"/>`).join("")}</osm>` });
      }
      return r.abort();
    });
    await page.addInitScript((sport) => { try {
      if (localStorage.getItem("tf:c5seed")) return;
      localStorage.setItem("tf:c5seed", "1"); localStorage.setItem("tf:welcomed", "true"); localStorage.setItem("tf:sport", JSON.stringify(sport));
    } catch {} }, opts.sport || "mtb");
    return p;
  }
  const load = async (page, hash = "") => {
    await page.goto(SITE + "index.html" + hash, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
    await page.waitForFunction(() => window.tfLeaflet && window.tfShowFound, null, { timeout: 30_000 });
  };
  // The open trail card, as a rider reads it.
  const card = (page) => page.evaluate(() => {
    const d = document.getElementById("detail"), seen = (id) => { const e = document.getElementById(id); return !!e && e.getBoundingClientRect().height > 0; };
    if (!d || d.hidden || !d.querySelector(".d-facts")) return null;
    return { title: (d.querySelector("h2") || {}).textContent || "", chip: (d.querySelector(".chips .chip") || {}).textContent || "", ebike: (document.getElementById("ebikeChip") || {}).textContent || "",
      plain: !!d.querySelector(".plain-note"), was: (d.querySelector(".was-name") || {}).textContent || "", rideIt: seen("followBtn"), toRide: seen("rideBtn"), goTo: seen("goBtn"),
      h: Math.round(d.getBoundingClientRect().height), sport: document.body.className, mapped: ([...d.querySelectorAll("dl.facts dt")].find((x) => x.textContent === "First mapped") || { nextElementSibling: {} }).nextElementSibling.textContent || "" };
  });
  const cardOf = async (page, title, ms = 25_000) => {
    await page.waitForFunction((t) => { const d = document.getElementById("detail"), h = d && !d.hidden && d.querySelector(".d-facts") && d.querySelector("h2"); return !!h && (!t || h.textContent === t); }, title, { timeout: ms })
      .catch(() => { throw new Error(`no trail card${title ? ` for “${title}”` : ""}`); });
    return card(page);
  };
  const show = (page, id, name) => page.evaluate(([id, name]) => window.tfShowFound({ type: "w", items: [{ id }], name }), [id, name]);
  const back = (page) => page.evaluate(() => { const b = document.getElementById("detailBack"); if (b && !document.getElementById("detail").hidden) b.click(); });

  // ---------- the card of a path with no bike tags, and the nightly facts on a card from search or a link ----------
  {
    const p = await open(), { page } = p;
    // A1: a hiking trail in a BC park (highway=path with ski-tour tags, no bicycle tag) opened in MTB with the chips
    // "Other new path | Class 1 likely OK" and Ride it, Go to trail, To ride (rule 13).
    await step(p, "mtbhunt", "Pass 5: a path with no bike tags shows no e-bike answer and no Ride it", async () => {
      await load(page);
      await page.evaluate(() => { window.tfLeaflet.setView([50.145, -122.985], 13, { animate: false }); });
      await show(page, 9000005, "Walkers Pass Test");
      const c = await cardOf(page, "Walkers Pass Test");
      if (c.ebike) throw new Error(`the card of a path with no bike tags says “${c.ebike.trim()}” for e-bikes`);
      if (!c.plain) throw new Error("the card does not say the map has no bike tags for this path");
      if (c.rideIt || c.toRide) throw new Error(`the card of a path with no bike tags offers ${c.rideIt ? "Ride it" : "To ride"}`);
      if (/new path/i.test(c.chip)) throw new Error(`the card calls an old path “${c.chip}”`);
      await back(page);
      // A real MTB trail with no bicycle tag (only mtb:scale) keeps its e-bike answer and its buttons.
      await show(page, 9000004, "Real Flow Test");
      const m = await cardOf(page, "Real Flow Test");
      if (!/likely OK/.test(m.ebike) || !m.rideIt || !m.toRide || m.plain) throw new Error(`an MTB trail with no bicycle tag lost its e-bike answer or buttons: ${JSON.stringify(m)}`);
      await back(page);
      // And a path of a riding area (tf:area in the nightly list), with a hiking grade and no bike tag.
      await show(page, 9000007, "Area Path Test");
      await cardOf(page, "Area Path Test");
      await page.waitForFunction(() => !document.querySelector("#detail .plain-note"), null, { timeout: 15_000 }).catch(() => {});   // the zone's list may come after the card
      const a = await card(page);
      if (a.plain || !a.rideIt) throw new Error("a riding area's path is treated as a path with no bike tags");
      await back(page);
    }, 0);
    // A tap on the card's "long" scrolled its Elevation title under the card's own Back and name row (2026-12-26, with
    // the cards cut by the sheet's handle in the other sports: scripts/phone6/check.mjs).
    await step(p, "mtbhunt", "A trail card's numbers scroll to their part, its title in view", async () => {
      await show(page, 9000004, "Real Flow Test");
      await cardOf(page, "Real Flow Test");
      await page.locator('#detail .d-facts [data-to="elev"]').first().click({ timeout: 8000 });
      await wait(600);
      const r = await page.evaluate(() => { const e = document.getElementById("elev"), h = e.previousElementSibling || e; return { title: Math.round(h.getBoundingClientRect().top), row: Math.round(document.querySelector("#detail .d-top").getBoundingClientRect().bottom) }; });
      if (r.title < r.row) throw new Error(`the part's title is ${r.row - r.title} px under the card's name row`);
      await back(page);
    }, 0);
    // A1: MTB search listed "Singing Pass Trail" and "High Note Trail" as "Trail · Whistler".
    await step(p, "mtbhunt", "Pass 5: MTB search leaves out walkers' paths with no bike tag", async () => {
      await back(page);   // a card left open by a failed step hides the search
      const find = async (q) => {
        await page.evaluate((q) => { const i = document.getElementById("trailQ"); if (i.closest("[hidden]")) { const t = document.querySelector('#tabbar [data-nav="new"]'); if (t) t.click(); } i.focus(); i.value = q; i.dispatchEvent(new Event("input", { bubbles: true })); }, q);
        await page.waitForFunction(() => { const u = document.getElementById("trailHits"); return u && !u.hidden && u.children.length > 0 && !/Loading|Searching/i.test(u.textContent); }, null, { timeout: 30_000 }).catch(() => {});
        await wait(1500);
        return page.evaluate(() => [...document.querySelectorAll("#trailHits .hit .hn")].map((x) => x.textContent.trim()));
      };
      const real = await find("Real Flow Test");
      if (!real.some((x) => /Real Flow Test/.test(x))) throw new Error(`the search does not find an MTB trail of the name list (${real.join(", ") || "no rows"})`);
      const area = await find("Area Path Test");
      if (!area.some((x) => /Area Path Test/.test(x))) throw new Error("a riding area's path with a hiking grade is left out of the search");
      const walk = await find("Walkers Pass Test");
      if (walk.some((x) => /Walkers Pass Test/.test(x))) throw new Error("the MTB search lists a ski-tour path with no bike tag");
      await page.evaluate(() => { const i = document.getElementById("trailQ"); i.value = ""; i.dispatchEvent(new Event("input", { bubbles: true })); i.blur(); document.getElementById("trailHits").hidden = true; });
    }, 0);
    // A3: a lift park trail read "Class 1 likely OK ... BC Parks e-bike policy" on the card from search (the map list
    // said "Ask the bike park"), a renamed trail lost "Was called", and a kept name showed as "Unnamed path".
    await step(p, "mtbhunt", "Pass 5: a card from search keeps the nightly facts (lift park, was called, kept name)", async () => {
      await back(page);
      await show(page, 9000001, "Lift Line Test");
      await cardOf(page, "Lift Line Test");
      await page.waitForFunction(() => /bike park/i.test((document.getElementById("ebikeChip") || {}).textContent || ""), null, { timeout: 15_000 }).catch(() => {});
      const l = await card(page);
      if (!/bike park/i.test(l.ebike)) throw new Error(`a lift park trail's card says “${l.ebike.trim() || "nothing"}” for e-bikes, not “Ask the bike park”`);
      await back(page);
      await show(page, 9000002, "New Name Test");
      const w = await cardOf(page, "New Name Test");
      if (!/Old Name Test/.test(w.was)) throw new Error("the card lost its “Was called” line");
      await back(page);
      await show(page, 9000003, "Kept Name Test");
      const k = await cardOf(page, null);
      if (k.title !== "Kept Name Test") throw new Error(`a kept name shows as “${k.title}” on the card`);
      await back(page);
    }, 0);
    // A6: a trail link pasted or tapped while the app was already open did nothing (the address was read once).
    await step(p, "mtbhunt", "Pass 5: a trail link opened in the page already open shows its card", async () => {
      await back(page);
      await page.evaluate(() => { location.hash = "#trail=w:9000002:New%20Name%20Test"; });
      await cardOf(page, "New Name Test", 15_000);
      if (await page.evaluate(() => /trail=/.test(location.hash))) throw new Error("the link stays in the address");
      await back(page);
    }, 0);
    // A5: changing the Key's colour mode left the open trail's line and the card's bar in the old colours.
    await step(p, "mtbhunt", "Pass 5: the Key's colour mode repaints the open trail and the Find trails lines", async () => {
      const look = () => page.evaluate(() => { const out = { found: [], box: [] };
        window.tfLeaflet.eachLayer((l) => { if (!(l instanceof L.Polyline) || l instanceof L.Polygon) return; const o = l.options;
          if (o.weight === 6 && o.color !== "#ffffff") out.found.push(o.color); if (o.weight === 4.5) out.box.push(o.color); });
        return { found: [...new Set(out.found)].join(), box: [...new Set(out.box)].sort().join(), bar: (document.querySelector("#detail .d-head .bar") || { style: {} }).style.background }; });
      const mode = (c) => page.evaluate((c) => document.querySelector(`.legend .lg-mode button[data-c="${c}"]`).click(), c);
      await back(page);
      await mode("diff");
      await show(page, 9000004, "Real Flow Test");
      await cardOf(page, "Real Flow Test");
      const a = await look();
      await mode("type"); await wait(600);
      const b = await look();
      if (!a.found || a.found === b.found) throw new Error(`the open trail's line keeps its colour (${a.found}) after Difficulty to Type`);
      if (a.bar === b.bar) throw new Error("the card's colour bar keeps the old colour");
      await back(page);
      // The Find trails list: every Blue trail around Whistler, drawn on the map.
      await mode("diff");
      await page.evaluate(() => { const z = document.getElementById("nameZone"); z.value = "wh"; z.dispatchEvent(new Event("change", { bubbles: true })); document.querySelector('.diff-chip:not(.lvl-chip)[data-d="blue"]').click(); });
      await page.waitForFunction(() => /\d+ Blue trail/.test((document.querySelector("#boxRes .box-head") || {}).textContent || ""), null, { timeout: 30_000 }).catch(() => { throw new Error("Find trails by level listed nothing"); });
      const c = await look();
      await mode("type"); await wait(600);
      const d = await look();
      if (!c.box || c.box === d.box) throw new Error(`the Find trails lines keep their colour (${c.box}) after Difficulty to Type`);
      await mode("diff");
      await page.evaluate(() => { const x = document.getElementById("boxClear"); if (x) x.click(); });
    }, 0);
    await p.ctx.close();
  }

  // ---------- trail links ----------
  // A2: a shared trail link opened with Skiing or Hunting saved built the card, but the page stayed in that sport and
  // hid it (the sheet showed nothing).
  for (const [sport, label] of [["ski", "Skiing"], ["hunt", "Hunting"]]) {
    const p = await open({ sport }), { page } = p;
    await step(p, "mtbhunt", `Pass 5: a trail link opened with ${label} saved shows the trail card`, async () => {
      await load(page, "#trail=w:9000004:Real%20Flow%20Test");
      const c = await cardOf(page, "Real Flow Test", 40_000);
      await wait(1500);
      const now = await card(page);
      if (!now || now.h < 100) throw new Error(`the trail card is built but not shown (height ${now ? now.h : 0})`);
      if (/sport-(ski|hunt)/.test(now.sport)) throw new Error(`the page stays in ${label} (${now.sport.trim()})`);
      if (!c.title) throw new Error("the card has no title");
    }, 0);
    await p.ctx.close();
  }
  // A3: the same lift park trail from a cold link (the zone's list not loaded yet) showed "Other new path" and
  // "Class 1 likely OK". The card comes first; the nightly facts fill in when the list arrives.
  {
    const p = await open({ slowZone: 3000 }), { page } = p;
    await step(p, "mtbhunt", "Pass 5: a cold trail link fills in the nightly facts and is never “Other new path”", async () => {
      await load(page, "#trail=w:9000001:Lift%20Line%20Test");
      const c = await cardOf(page, "Lift Line Test", 40_000);
      if (/new path/i.test(c.chip)) throw new Error(`a trail that is not new opens as “${c.chip}”`);
      await page.waitForFunction(() => /bike park/i.test((document.getElementById("ebikeChip") || {}).textContent || ""), null, { timeout: 20_000 })
        .catch(async () => { throw new Error(`the lift park trail's card still says “${((await card(page)) || {}).ebike || "nothing"}” for e-bikes once the zone's list is in`); });
    }, 0);
    await p.ctx.close();
  }
  // A7: "today" on a new-trail line counted 24-hour blocks: a trail mapped at 11:59 pm yesterday read "today" all day.
  {
    let v1 = "";
    const p = await open({ v1: () => v1 }), { page } = p;
    await step(p, "mtbhunt", "Pass 5: a trail mapped late yesterday is “1 day ago”, not “today”", async () => {
      await load(page);
      // The last minute of yesterday on the phone's clock (not in the first two minutes of a day, when 24 h blocks agree).
      v1 = await page.evaluate(async () => { for (;;) { const n = new Date(); if (n.getHours() || n.getMinutes() > 1) return new Date(new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime() - 60000).toISOString().slice(0, 19) + "Z"; await new Promise((r) => setTimeout(r, 5000)); } });
      await show(page, 9000004, "Real Flow Test");
      const c = await cardOf(page, "Real Flow Test");
      if (!/1 day ago/.test(c.mapped)) throw new Error(`First mapped reads “${c.mapped.trim()}” for a trail mapped at 11:59 pm yesterday`);
    }, 0);
    await p.ctx.close();
  }
  // B12: the Today line under the map ("Loam here: Damp (52, estimate)") had no source and no time (rule 9).
  {
    const p = await open({ wx: true }), { page } = p;
    await step(p, "mtbhunt", "Pass 5: the Today line under the map says where its reading comes from and when", async () => {
      await load(page);
      await page.waitForFunction(() => { const t = document.getElementById("peekToday"); return t && !t.hidden && /Loam here|Snow likely|frozen/i.test(t.textContent); }, null, { timeout: 30_000 })
        .catch(() => { throw new Error("the Today line did not show"); });
      const src = await page.evaluate(() => (document.querySelector("#peekToday .now-src") || {}).textContent || "");
      if (!/^(Open-Meteo|Environment Canada), .*\d/.test(src)) throw new Error(`the Today line shows no source and time (“${src}”)`);
      // At phone size the reading shows on the Trails page, as the grey line of Where to ride today.
      await page.evaluate(() => { const t = document.querySelector('#tabbar [data-nav="new"]'); if (t) t.click(); });
      await page.waitForFunction(() => { const m = document.querySelector('.hub-card[data-hub="today"] small'); return m && /Loam here|Snow likely|frozen/i.test(m.textContent); }, null, { timeout: 15_000 })
        .catch(() => { throw new Error("the Trails page shows no reading under Where to ride today"); });
      // the sheet slides up after the tab tap: wait for the row to be on screen (it failed on the test's WebKit, 2026-12-18)
      await page.waitForFunction(() => { const s = document.querySelector('.hub-card[data-hub="today"] small .now-src'), r = s && s.getBoundingClientRect(); return !!r && r.height > 0 && r.top < innerHeight; }, null, { timeout: 8000 }).catch(() => {});
      const row = await page.evaluate(() => { const m = document.querySelector('.hub-card[data-hub="today"] small'), s = m.querySelector(".now-src"), c = m.closest(".hub-card").getBoundingClientRect(), r = s && s.getBoundingClientRect();
        return { src: s ? s.textContent : "", seen: !!r && r.height > 0 && r.top < innerHeight, out: !!r && (r.right > c.right + 1 || r.bottom > c.bottom + 1) }; });
      if (!/^(Open-Meteo|Environment Canada), .*\d/.test(row.src) || !row.seen) throw new Error(`Where to ride today's reading shows no source and time (“${row.src}”)`);
      if (row.out) throw new Error("the source and time run past the row at phone size");
    }, 0);
    await p.ctx.close();
  }
  // Code review 2026-12-18: the time on the Today line was the cell's next-try marker, not when it was read. A refresh
  // that failed (no signal, a 429) kept the old reading and moved the marker, so a 4-hour-old loam value read
  // "Open-Meteo, 25 minutes ago", again after each failed try (rule 9).
  {
    const p = await open({ wx: true }), { page } = p;
    await step(p, "mtbhunt", "Pass 5: the Today line keeps the time of its reading when a refresh fails", async () => {
      await load(page);
      const src = () => page.evaluate(() => (document.querySelector("#peekToday .now-src") || {}).textContent || "");
      await page.waitForFunction(() => /^Open-Meteo, .*\d/.test((document.querySelector("#peekToday .now-src") || {}).textContent || ""), null, { timeout: 30_000 })
        .catch(() => { throw new Error("the Today line did not show a live reading"); });
      const read = await src();
      // Four hours on, with Open-Meteo out of reach: the reading stays, and so must its time.
      let failed = 0;
      await page.route(/api\.open-meteo\.com/, (r) => { if (/soil_moisture/.test(r.request().url())) failed++; return r.fulfill({ status: 503, contentType: "text/plain", headers: { "access-control-allow-origin": "*" }, body: "Service Unavailable" }); });
      await page.evaluate(() => { const real = Date.now.bind(Date); Date.now = () => real() + 4 * 3600e3; window.tfLeaflet.fire("moveend"); });
      for (let i = 0; i < 40 && !failed; i++) await wait(500);
      if (!failed) throw new Error("the Today line did not try to read the loam again after 4 hours");
      await wait(2000);
      const now = await src();
      if (now !== read) throw new Error(`a reading of “${read}” says “${now || "nothing"}” after a refresh that failed 4 hours later`);
    }, 0);
    await p.ctx.close();
  }
  // MTB bug hunt 6 (2027-01-01, Friday test): Lord of the Squirrels, under 27 to 210 cm of snow at -4°C with more snow
  // coming, read "Likely snow-free from about Monday", and its Monday cell showed a Loam number: two days ahead the
  // weather service's snow depth slides from one model's value to another's (176 cm to 23 cm in four hours that
  // evening), and the card took the slide for a melt (snow-seam.js). Here: 80 cm of snow on frozen ground that slides to
  // 1 cm in four hours, a day and a half ahead.
  {
    const slide = (f) => {
      const h = f.hourly, now = h.time.indexOf(f.current.time), at = now + 40;   // where the model changes: 40 to 43 hours ahead
      h.snow_depth = h.time.map((x, i) => (i < at ? 0.8 : i >= at + 4 ? 0.01 : 0.8 - (0.79 * (i - at + 1)) / 4));
      h.soil_temperature_0cm = h.time.map(() => -3); h.temperature_2m = h.time.map(() => -4);
    };
    const p = await open({ wx: slide }), { page } = p;
    await step(p, "mtbhunt", "Hunt 6: snow on a trail doesn't vanish two days ahead where the weather service changes model", async () => {
      await load(page);
      await show(page, 9000004, "Real Flow Test");
      await cardOf(page, "Real Flow Test");
      await page.waitForFunction(() => { const e = document.querySelector("#wx .lmi-snowing"); return e && /under snow/i.test(e.textContent); }, null, { timeout: 30_000 })
        .catch(() => { throw new Error("the card of a trail under 80 cm of snow shows no “Likely under snow”"); });
      const card = await page.evaluate(() => ({ snow: document.querySelector("#wx .lmi-snowing").textContent.replace(/\s+/g, " "),
        days: [...document.querySelectorAll("#wx table tr")].map((r) => [...r.children].map((c) => c.textContent.replace(/\s+/g, " ").trim())).filter((r) => r.length > 2) }));
      if (/snow-free/i.test(card.snow)) throw new Error(`snow that slides off in four hours at -4°C reads as a melt: “${card.snow.slice(-60)}”`);
      const ahead = card.days.slice(2), bare = ahead.filter((r) => !/\d cm$/.test(r.at(-1)));
      if (ahead.length < 2) throw new Error(`the card shows ${ahead.length} coming days, so the days after the slide were not read`);
      if (bare.length) throw new Error(`a coming day shows “${bare[0].at(-1)}” in the Loam column where the snow is still about 80 cm (${bare[0][0]})`);
    }, 0);
    // The same evening: Comfortably Numb, "Likely under snow" on its card, read "Loam 70 · Slippery" in Saved › Want to
    // ride (a Loam number in the prime range would have read "Prime" there). The saved lists say snow first too.
    await step(p, "mtbhunt", "Hunt 6: a saved trail under snow reads Snow under Want to ride, never a Loam word", async () => {
      await page.evaluate(() => document.getElementById("rideBtn").click());
      await page.evaluate(() => { const t = document.querySelector('#tabbar [data-nav="saved"]'); if (t) t.click(); });
      const pill = await page.waitForFunction(() => { const e = [...document.querySelectorAll(".loam")].find((x) => x.closest("li") && x.getBoundingClientRect().height > 0); return e ? e.textContent.replace(/\s+/g, " ").trim() : null; }, null, { timeout: 15_000 })
        .then((h) => h.jsonValue()).catch(() => { throw new Error("the saved trail shows no reading under Want to ride"); });
      if (!/^Snow \d+ cm/.test(pill)) throw new Error(`a saved trail under 80 cm of snow reads “${pill}” under Want to ride`);
    }, 0);
    await p.ctx.close();
  }
}
