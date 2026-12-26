// Hunting bug hunt, pass 4 (alex's Friday burn, 2026-12-25): the checks of the spot card, the Hunt forecast, the
// seasons and Hunting in native 3D. Called by scripts/phone-test.mjs with its own helpers:
// hunt4CardCheck({ phone, step, SITE, wait, SPORTS, wxThreeModels, appStandIn, iosKeys }).
// What this hunt found, each step below failing before its fix:
//  - With no signal, a spot far from the last one kept the last spot's Hunt forecast and "Today: Okay" under
//    "Couldn't load the weather" (Pemberton's forecast on an Ontario spot).
//  - Each new weather answer closed the folds the person had opened ("Next 12 hours", "What these times mean"): with a
//    forecast kept on the phone and no signal, that was every 20 seconds.
//  - Ontario's moose gun season filed under "2-4" (WMUs 2 to 4) was never read: WMU 3 showed no moose at all; a table's
//    heading showed as a species ("Ruffed grouse seasons (no season for spruce grouse in these units)"); a unit the
//    season file lists nothing for said nothing about seasons; a trip there was named "Hunt in 30" (the bare number).
//  - A place with two outlines of one name showed its rule again under its own lead, and two areas of one kind two
//    chips that read the same.
//  - Inuvik and Norman Wells (Northwest Territories) read "Yukon: no hunting zone here on the map".
//  - The Hunt forecast's first star was an outlined line icon, the other four filled text stars.
//  - "1 tags" and "drawn from 1 pts"; the Key said "Map layers" for the menu named "Layers".
//  - A tap on the map while a pin was being placed opened the spot card (the pin side is in ski-points.js).
//  - French: "Fair", "minor ... to ...", the harvest summary's species, "General", "Snares", "Crow", "0.7" and "70%".
//  - Native 3D (iPhone and Android): the range rings had no distances; slope angle and slope direction switched in Layers
//    never reached an open native map; parks and the scent cone were filled twice, and a closed area's striped fill
//    went as a colour that is no colour (drawn 60% black).
// The places and seasons here are made up where a file is stubbed (Ontario's seasons, Prince Edward Island's areas).

const ON_SEASONS = { updated: "2026-12-15T18:53:44.727Z", src: "Ontario Hunting Regulations Summary (resident seasons)", url: "https://www.ontario.ca/document/ontario-hunting-regulations-summary/", wmu: {
  "2-4": [["Moose", "Rifles, shotguns, muzzle-loading guns and bows", "", "Oct 10 - Dec 15", 0]],
  3: [["White-tailed deer", "Bows only", "", "Sept 1 - Oct 9", 0], ["Ruffed grouse seasons (no season for spruce grouse in these units)", "", "", "Sept 15 - Dec 31", 0]],
} };
// Four squares over the middle of Prince Edward Island (46.25 to 46.35 N, 63.25 to 63.15 W), in the areas files' own
// packing (the first corner times 10,000, then steps): one park in two outlines, and two wilderness areas.
const SQ = { b: [46.25, -63.25, 46.35, -63.15], g: [[462500, -632500, 1000, 0, 0, 1000, -1000, 0]] };
const PE_AREAS = { updated: "2026-12-15T00:00:00.000Z", areas: [
  { k: "national", n: "Test National Park", p: "pe", ...SQ }, { k: "national", n: "Test National Park", p: "pe", ...SQ },
  { k: "wild", n: "Test Wilderness One", p: "pe", ...SQ }, { k: "wild", n: "Test Wilderness Two", p: "pe", ...SQ },
] };

export async function hunt4CardCheck(h) {
  const { phone, step, SITE, wait, SPORTS, wxThreeModels, appStandIn, iosKeys } = h;
  if (!SPORTS.includes("hunt")) return;
  const json = (r, body) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: typeof body === "string" ? body : JSON.stringify(body) });
  const S = "hunt4";
  // The weather: a stand-in that answers like Open-Meteo for three models (phone-test.mjs wxThreeModels), or nothing
  // at all (wx.on false: no signal).
  async function open(lang, setup) {
    const p = await phone(), { page } = p, wx = { on: true };
    p.wx = wx;
    await page.route(/open-meteo\.com/, (r) => (wx.on && wxThreeModels ? json(r, wxThreeModels(r.request().url())) : r.abort()));
    await page.route("**/data/hunting/seasons-on.json*", (r) => json(r, ON_SEASONS));
    await page.route("**/data/hunting/areas-pe.json*", (r) => json(r, PE_AREAS));
    await page.addInitScript((l) => { try { localStorage.setItem("tf:sport", JSON.stringify("hunt")); if (l) localStorage.setItem("tf:lang", l); localStorage.removeItem("tf:huntAlarms"); } catch {} }, lang || "");
    if (setup) await setup(p);
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(500);
    await page.keyboard.press("Escape").catch(() => {});
    await page.evaluate(() => { const el = document.getElementById("sport"); if (el.value !== "hunt") { el.value = "hunt"; el.dispatchEvent(new Event("change")); } });
    await page.waitForFunction(() => document.body.classList.contains("sport-hunt") && window.tfHunt && window.tfHunt.trip && window.tfLeaflet, null, { timeout: 20_000 });
    await page.evaluate(() => { const t = document.querySelector("#tabbar [data-nav=hunt]"); if (t) t.click(); });   // the Hunt page up, so its cards are on screen
    await wait(600);
    return p;
  }
  // The spot card at a place, once its zone line is written.
  const spotAt = async (page, lat, lon, zoom = 10) => {
    await page.evaluate(([a, b, z]) => { const d = document.querySelector("dialog[open]"); if (d) d.close(); window.tfLeaflet.setView([a, b], z, { animate: false }); window.tfHunt.trip.openAt(a, b); }, [lat, lon, zoom]);
    await page.waitForFunction(() => !!document.querySelector("#hnSpot .hn-zone"), null, { timeout: 25_000 });
    await wait(400);
    return page.evaluate(() => { document.querySelectorAll("#hnSpot details").forEach((d) => { d.open = true; }); return document.getElementById("hnSpot").innerText; });
  };

  {
    const p = await open(""), { page } = p;
    try {
      if (!wxThreeModels) throw new Error("hunt4CardCheck needs phone-test.mjs's wxThreeModels");
      await step(p, S, "Hunting pass 4: the Hunt forecast draws its five stars the same way", async () => {
        await spotAt(page, 50.32, -122.8);   // Pemberton
        await page.waitForFunction(() => !!document.querySelector("#hnCast .hn-stars"), null, { timeout: 20_000 });
        const r = await page.evaluate(() => { const s = document.querySelector("#hnCast .hn-stars"); return { svg: s.querySelectorAll("svg").length, text: s.textContent.trim() }; });
        if (r.svg !== 5 || r.text) throw new Error(`a forecast row has ${r.svg} drawn stars and the text "${r.text}" (five drawn stars, no text star)`);
      }, 300);
      await step(p, S, "Hunting pass 4: a new weather answer keeps the folds the person opened", async () => {
        await page.waitForFunction(() => !!document.querySelector("#hnWx details") && !!document.querySelector("#hnSky details:not([id])"), null, { timeout: 20_000 });
        await page.evaluate(() => { document.querySelector("#hnWx details").open = true; document.querySelector("#hnSky details:not([id])").open = true; });
        await page.evaluate(() => window.tfHunt.trip.openAt(50.36, -122.74));   // 6 km on: its own weather, both cards written again
        await page.waitForFunction(() => /50\.36/.test((document.querySelector("#hnWx") || {}).innerText || ""), null, { timeout: 20_000 });
        await wait(600);
        const r = await page.evaluate(() => ({ hours: document.querySelector("#hnWx details").open, times: document.querySelector("#hnSky details:not([id])").open }));
        if (!r.hours || !r.times) throw new Error(`after the next weather answer, "Next 12 hours" is ${r.hours ? "open" : "closed"} and "What these times mean" is ${r.times ? "open" : "closed"}`);
      }, 300);
      await step(p, S, "Hunting pass 4: with no signal, a far spot doesn't keep the last spot's Hunt forecast", async () => {
        p.wx.on = false;
        await spotAt(page, 48.7874, -82.0554, 9);   // Ontario, 3,000 km from Pemberton
        await page.waitForFunction(() => /Couldn't load the weather/.test((document.getElementById("hnWx") || {}).innerText || ""), null, { timeout: 30_000 });
        await wait(800);
        const r = await page.evaluate(() => ({ cast: (document.getElementById("hnCast") || {}).innerText || "", now: (document.getElementById("hnNow") || {}).innerText || "" }));
        p.wx.on = true;
        if (/Hunt forecast/.test(r.cast) || /Today:/.test(r.now)) throw new Error(`under "Couldn't load the weather" the card still shows ${/Hunt forecast/.test(r.cast) ? "the Hunt forecast" : ""}${/Today:/.test(r.now) ? ` "${r.now.replace(/\s+/g, " ").slice(0, 80)}"` : ""} of the spot before`);
      }, 300);
      await step(p, S, "Hunting pass 4: an Ontario unit reads the season filed under a range of units, and a heading isn't a species", async () => {
        const t = await spotAt(page, 51.3785, -93.2794, 9);   // WMU 3
        if (!/WMU 3\b/.test(t)) throw new Error(`the spot isn't in Ontario's WMU 3 ("${t.replace(/\s+/g, " ").slice(0, 80)}")`);
        if (!/Moose/.test(t) || !/Oct 10 - Dec 15/.test(t)) throw new Error("WMU 3 doesn't show the moose season filed under \"2-4\"");
        if (/seasons \(no season/.test(t) || !/Ruffed grouse/.test(t)) throw new Error("a table's heading shows as a species name (\"Ruffed grouse seasons (no season for spruce grouse in these units)\")");
      }, 300);
      await step(p, S, "Hunting pass 4: a unit with no season dates on file says so, with the regulations' link", async () => {
        const t = await spotAt(page, 49.8632, -88.5174, 9);   // WMU 20: nothing in the (stubbed) season file
        const r = await page.evaluate(() => { const n = document.querySelector("#hnSpot .hn-nodates"), a = n && n.querySelector("a"); return { text: n ? n.innerText : "", href: a ? a.href : "" }; });
        if (!/no season dates on file for WMU 20/.test(r.text) || !/ontario\.ca/.test(r.href)) throw new Error(`WMU 20 has no seasons in the file and the card says "${r.text}" (link "${r.href}")`);
        if (/In season today|No general season today/.test(t)) throw new Error("a unit with no dates on file still makes a claim about today's seasons");
      }, 300);
      await step(p, S, "Hunting pass 4: an Ontario zone has its name, not a bare number", async () => {
        const z = await page.evaluate(() => window.tfHunt.zoneAt(48.7874, -82.0554));
        if (z !== "WMU 30") throw new Error(`the zone at a spot in Ontario's WMU 30 reads "${z}" (a trip was named "Hunt in 30")`);
      }, 200);
      await step(p, S, "Hunting pass 4: a place with two outlines leads once, and two areas of one kind give one chip", async () => {
        const t = await spotAt(page, 46.3, -63.2, 10);
        const n = (re) => (t.match(re) || []).length;
        const chips = await page.evaluate(() => [...document.querySelectorAll("#hnSpot .hn-chip")].map((c) => c.innerText.trim()));
        if (!/No hunting here/.test(t)) throw new Error("the made-up national park doesn't lead the card");
        if (n(/Test National Park/g) !== 1) throw new Error(`the park's name shows ${n(/Test National Park/g)} times on its card (once, in the lead)`);
        if (chips.filter((c) => c === "Wilderness area").length !== 1) throw new Error(`the chips read ${JSON.stringify(chips)} (one "Wilderness area")`);
      }, 300);
      await step(p, S, "Hunting pass 4: Inuvik reads the Northwest Territories, not Yukon", async () => {
        const t = await spotAt(page, 68.36, -133.72, 8);
        const z = await page.evaluate(() => document.querySelector("#hnSpot .hn-zone").innerText);
        if (!/^Northwest Territories/.test(z)) throw new Error(`a spot at Inuvik reads "${z}"`);
        if (!/NWT hunting regulations/.test(t)) throw new Error("the card at Inuvik has no link to the Northwest Territories' regulations");
      }, 300);
      await step(p, S, "Hunting pass 4: one tag is \"1 tag\", one point \"1 pt\"", async () => {
        const t = await spotAt(page, 50.9, -121.9, 10) + await spotAt(page, 55.2, -112.5, 9);   // BC MU 3-32 and Alberta WMU 503: draws with one tag
        const bad = t.match(/\b1 tags\b|\b1 pts\b/g);
        if (bad) throw new Error(`the draws read "${bad[0]}"`);
      }, 300);
      await step(p, S, "Hunting pass 4: a map tap while a pin is being placed leaves the spot card alone", async () => {
        await page.evaluate(() => { const x = document.querySelector("#hnSpot .hn-x"); if (x) x.click(); });
        await wait(300);
        const r = await page.evaluate(async () => {
          document.body.classList.add("sp-picking");
          const c = window.tfLeaflet.getCenter();
          window.tfLeaflet.fire("click", { latlng: c, containerPoint: window.tfLeaflet.latLngToContainerPoint(c), originalEvent: { target: window.tfLeaflet.getContainer() } });
          await new Promise((ok) => setTimeout(ok, 900));
          document.body.classList.remove("sp-picking");
          return !document.getElementById("hnSpot").hidden;
        });
        if (r) throw new Error("the spot card opened under the tap that places a pin");
      }, 300);
      await step(p, S, "Hunting pass 4: the Key names the Layers menu by its name", async () => {
        const src = await page.evaluate(() => fetch("hunting.js").then((r) => r.text()));
        if (/turn some on in Map layers/.test(src)) throw new Error("the Key's empty text says \"Map layers\": the menu is \"Layers\"");
      }, 100);
    } finally { await p.ctx.close().catch(() => {}); }
  }

  // French (Canadian): the card's leftovers.
  {
    const p = await open("fr"), { page } = p;
    try {
      await step(p, S, "Hunting pass 4: the spot card's leftovers read in French", async () => {
        // The spot card open inside a town (Whistler village): its lead says the town's rule, and the TODAY line over it
        // said the same words again ("Le tir est souvent interdit ici" twice on one screen; the step's own twice-on-screen
        // check caught it on the phone check, 2026-12-25).
        await page.evaluate(() => window.tfHunt.spot(50.1163, -122.9574)); await wait(1500);
        const lead = await page.evaluate(() => { const b = document.querySelector("#hnSpot:not([hidden]) .hn-stop b"), now = document.getElementById("hnNow"); return { head: b ? b.textContent.trim() : "", now: now && !now.hidden ? now.innerText : "" }; });
        if (!lead.head) throw new Error("the test's town spot shows no lead on its card");
        if (lead.now.includes(lead.head)) throw new Error(`the TODAY line repeats the card's lead: "${lead.head}"`);
        await page.waitForFunction(() => window.tfLang && window.tfLang.lang === "fr" && window.tfLang.t && window.tfLang.t("Fair") !== "Fair", null, { timeout: 20_000 });
        const want = [["Fair", "Passable"], ["Poor", "Mauvais"], ["Great", "Excellent"], ["Snares", "Collets"], ["Crow", "Corneille"], ["Male pheasant", "Faisan mâle"],
          ["· minor 10 h 25 to 11 h 25, 18 h 40 to 19 h 40", "· mineures 10 h 25 à 11 h 25, 18 h 40 à 19 h 40"],
          ["Harvest in MU 3-32: mule deer 30%, black bear 38% success", "Récolte en MU 3-32 : succès cerf mulet 30\u00a0%, ours noir 38\u00a0%"],
          ["General: Antlered and antlerless, Nov 1 - Nov 30", "Général : Avec et sans bois, 1er nov. au 30 nov."],
          ["4 Point Bucks, Sept 1 - Sept 9", "Mâles à 4 pointes, 1er sept. au 9 sept."],
          ["Rifle: Nov 1 - Nov 30; Archery only: Sept 1 - Oct 31", "Carabine : 1er nov. au 30 nov.; Arc seulement : 1er sept. au 31 oct."],
          ["drawn from 1 pt (95%)", "tiré dès 1 pt (95\u00a0%)"], ["1 tag", "1 étiquette"],
          ["Wildlife reserve (Quebec): Réserve faunique des Laurentides", "Réserve faunique (Québec) : Réserve faunique des Laurentides"]];
        const got = await page.evaluate((w) => w.map(([en]) => window.tfLang.t(en)), want);
        const bad = want.map(([en, fr], i) => (got[i].replace(/\s+/g, " ") === fr.replace(/\s+/g, " ") ? "" : `"${en}" reads "${got[i]}"`)).filter(Boolean);
        if (bad.length) throw new Error(bad.slice(0, 3).join("; "));
        await spotAt(page, 50.32, -122.8);
        await page.waitForFunction(() => !!document.querySelector("#hnWx .hn-stats"), null, { timeout: 20_000 });
        const stats = await page.evaluate(() => document.querySelector("#hnWx .hn-stats").innerText.replace(/\s+/g, " "));
        if (/\d%/.test(stats) || /\d\.\d/.test(stats)) throw new Error(`the weather numbers are in English form on the French card ("${stats}")`);
      }, 300);
    } finally { await p.ctx.close().catch(() => {}); }
  }

  // Native 3D, as the iPhone app opens the page (the app stand-in of the "App builds" checks).
  if (appStandIn && iosKeys) {
    const keys = [...(await iosKeys())];
    const p = await open("", async (q) => {
      await q.ctx.addInitScript(appStandIn, { platform: "ios", keys, admin: false, photos: "sharp" });
      // (after the stand-in, which starts in Skiing) Hunting with zones, parks, the scent cone and the range rings on.
      await q.page.addInitScript(() => { try { localStorage.setItem("tf:sport", JSON.stringify("hunt")); localStorage.setItem("tf:huntLayers2", JSON.stringify(["zones", "rules", "wind", "rings"])); localStorage.setItem("tf:welcomed", "true"); } catch {} });
    });
    const { page } = p;
    const hunts = () => page.evaluate(() => { const t = window.__tm, o = t.opens[t.opens.length - 1], sent = (t.layers || []).filter((l) => l.key === "hunt").map((l) => l.data); return sent.length ? sent[sent.length - 1] : (o && o.layers && o.layers.hunt) || ""; });
    try {
      await step(p, S, "Hunting pass 4 (iPhone, native 3D): the range rings carry their distances", async () => {
        await page.evaluate(() => { window.tfLeaflet.setView([51.4, -116.5], 13, { animate: false }); window.tfHunt.spot(51.4, -116.5); });   // Yoho National Park
        await wait(2500);
        await page.locator("#btn3d").tap({ timeout: 10_000 });
        await page.waitForFunction(() => window.__tm && window.__tm.opens.length > 0, null, { timeout: 15_000 });
        await wait(2500);
        const d = JSON.parse((await hunts()) || "{}");
        const names = ((d.labels || {}).features || []).map((f) => f.properties.tl).filter((t) => /^\d+ m$/.test(t || ""));
        if (!((d.rings || {}).features || []).length) throw new Error("the native map got no range rings");
        if (!names.length) throw new Error("the range rings went to the native map with no distance on any of them");
      }, 300);
      await step(p, S, "Hunting pass 4 (iPhone, native 3D): parks and the scent cone are filled once, and stripes never go as a colour", async () => {
        const r = await page.evaluate(() => {
          const t = window.__tm, lines = JSON.parse((t.trails && t.trails.lines) || t.opens[t.opens.length - 1].lines).features;
          const filled = lines.filter((f) => /Polygon/.test(f.geometry.type) && f.properties.fa > 0);
          return { odd: filled.filter((f) => typeof f.properties.fc !== "string").length, filled: filled.length };
        });
        const d = JSON.parse((await hunts()) || "{}");
        if (!((d.fills || {}).features || []).length) throw new Error("Hunting's own layer got no park to fill at Yoho");
        if (r.odd) throw new Error(`${r.odd} area(s) went to the native map with a fill colour that is no colour (a closed area's stripes: drawn 60% black)`);
        if (r.filled) throw new Error(`${r.filled} area(s) of Hunting are filled with the trails too: Hunting's own layer already fills them (twice as dark)`);
      }, 300);
      await step(p, S, "Hunting pass 4 (iPhone, native 3D): slope angle switched in Layers reaches the open native map", async () => {
        const n = await page.evaluate(() => { window.__h4g = 0; window.addEventListener("tf:ground", () => { window.__h4g++; }); const c = document.querySelector("#hnLayerList [data-k=slope]"); c.checked = true; c.dispatchEvent(new Event("change", { bubbles: true })); return 1; });
        await wait(2500);
        const on = await page.evaluate(() => window.__h4g);
        await page.evaluate(() => { window.__h4g = 0; const c = document.querySelector("#hnLayerList [data-k=slope]"); c.checked = false; c.dispatchEvent(new Event("change", { bubbles: true })); });
        await wait(2500);
        const off = await page.evaluate(() => window.__h4g);
        if (!n || !on || !off) throw new Error(`the ground layers were told ${on} time(s) when slope angle went on and ${off} when it went off (once each)`);
      }, 300);
    } finally { await p.ctx.close().catch(() => {}); }
  }
}
