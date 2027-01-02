// What alex's two recordings of 2027-01-01 showed (iPhone, Skiing then MTB), each step failing before its fix.
// Called by scripts/phone-test.mjs with its own helpers: recording0101Check({ phone, step, SITE, wait, SPORTS, wxThreeModels }).
//  - MTB in Loam colours: the Key named its sources but not when they were read (rule 9), and the trails were plain grey
//    while the loam was read, with nothing saying so.
//  - Skiing today, open: no read time by its snow and temperatures (rule 9). The same card in the other sports too.
//  - The Avalanche card's weather went back to "Loading the avalanche weather…" on every move of the map.
//  - "Backcountry areas" had its line icon at first, then the colour emoji once the map had moved (rule 7).

export async function recording0101Check(h) {
  const { phone, step, SITE, wait, SPORTS, wxThreeModels } = h;
  let bulletinIn = () => {};
  const bulletin = new Promise((ok) => { bulletinIn = ok; });   // Skiing's avalanche bulletin waits for it
  const net = { hold: 0 };   // the weather service's answers wait this long (ms)
  async function open(sport, lang) {
    const p = await phone(), { page } = p;
    await page.route(/open-meteo\.com/, async (r) => { if (net.hold) await wait(net.hold); await r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: wxThreeModels(r.request().url()) }).catch(() => {}); });
    if (sport === "ski") await page.route(/\/data\/avalanche\.json/, async (r) => { await bulletin; await r.fallback().catch(() => {}); });
    await page.addInitScript(([s, l]) => { try { if (l) localStorage.setItem("tf:lang", l); localStorage.setItem("tf:sport", JSON.stringify(s)); localStorage.setItem("tf:map3d", "false"); localStorage.setItem("tf:termsOk", JSON.stringify({ v: 99, at: Date.now() })); } catch {} }, [sport, lang || ""]);
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForFunction(() => window.tfWx && window.tfLeaflet && window.tfTodaySport && document.getElementById("sportMapBtn"), null, { timeout: 30_000 });
    return p;
  }
  const see = (page, lat, lon, z) => page.evaluate(([a, b, z]) => { window.tfLeaflet.setView([a, b], z, { animate: false }); }, [lat, lon, z]);

  if (SPORTS.includes("ski")) {
    const p = await open("ski"), { page } = p;
    try {
      await see(page, 50.1, -122.9, 12);
      await page.evaluate(() => document.querySelectorAll("#tabbar [data-nav]")[1].click());
      await step(p, "ski", "Avalanche weather: a small move of the map keeps the last reading, named as the last spot's", async () => {
        const ready = () => page.waitForFunction(() => { const t = (document.getElementById("avWx") || {}).textContent || ""; return /Avalanche weather at/.test(t) && !/last spot/.test(t); }, null, { timeout: 20_000 });
        // The weather came in before the bulletin (a fresh opening: PR 1608's phone test, 2027-01-02): once the bulletin is in,
        // the reading kept is this forecast area's, and the first move keeps it too.
        await ready(); bulletinIn();
        await page.waitForFunction(() => /Issued/.test((document.getElementById("avCard") || {}).textContent || ""), null, { timeout: 15_000 }).catch(() => {});
        await wait(300); await ready();
        net.hold = 1500;
        // Every text the card shows until the new reading is in.
        await page.evaluate(() => { const seen = window.__seen = []; const add = () => { const t = (document.getElementById("avWx") || {}).textContent || ""; if (t !== seen[seen.length - 1]) seen.push(t); }; window.__mo = new MutationObserver(add); window.__mo.observe(document.getElementById("avCard"), { childList: true, subtree: true, characterData: true }); });
        await see(page, 50.18, -122.9, 12);
        await page.waitForFunction(() => window.__seen.length, null, { timeout: 5000 }).catch(() => {});
        const mid = await page.evaluate(() => window.__seen.slice());
        if (mid.some((t) => /Loading the avalanche weather/.test(t))) throw new Error("a small move of the map put the avalanche weather back to Loading");
        if (!mid.some((t) => /last spot/.test(t))) throw new Error(`the kept reading doesn't say it is the last spot's: "${(mid[0] || "nothing changed").slice(0, 90)}"`);
        await ready();
        // Its time is in the block (rule 9), and half an hour later a move doesn't bring it back.
        if (!/Weather read/.test(await page.evaluate(() => document.getElementById("avWx").textContent))) throw new Error("the avalanche weather doesn't say when it was read");
        await page.evaluate(() => { window.__seen.length = 0; const d = Date.now; Date.now = () => d() + 31 * 60000; });
        await see(page, 50.1, -122.9, 12);
        await page.waitForFunction(() => window.__seen.length, null, { timeout: 5000 }).catch(() => {});
        if (await page.evaluate(() => window.__seen.some((t) => /last spot/.test(t)))) throw new Error("a reading over half an hour old came back after a move");
        await ready();
        // Far away: no old reading.
        await page.evaluate(() => { window.__seen.length = 0; });
        await see(page, 51.3, -116.9, 12);
        await page.waitForFunction(() => window.__seen.length, null, { timeout: 5000 }).catch(() => {});
        const far = await page.evaluate(() => { window.__mo.disconnect(); return window.__seen.slice(); });
        net.hold = 0;
        if (far.some((t) => /last spot/.test(t))) throw new Error("400 km away the card still showed the last spot's weather");
      });
      await step(p, "ski", "Backcountry areas keeps its line icon after the map moves; no colour emoji in the Ski page", async () => {
        await see(page, 36.7, 137.85, 11); await wait(400);   // Hakuba: its list is Japan's
        await see(page, 50.1, -122.9, 12); await wait(600);
        const r = await page.evaluate(() => {
          const b = document.querySelector("#skiPane .sa-open"), out = [];
          const w = document.createTreeWalker(document.getElementById("skiPane"), NodeFilter.SHOW_TEXT);
          for (let n = w.nextNode(); n; n = w.nextNode()) if (/\p{Emoji_Presentation}|⛰/u.test(n.data) && !/^(STYLE|SCRIPT)$/.test(n.parentElement.tagName)) out.push(n.data.trim().slice(0, 40));
          return { b: b && b.textContent.trim(), icon: !!(b && b.querySelector("svg")), out };
        });
        if (!r.b) throw new Error("no Backcountry areas button");
        if (!r.icon || /⛰/.test(r.b)) throw new Error(`"${r.b}" has no line icon`);
        if (r.out.length) throw new Error(`emoji in the Ski page: ${r.out.slice(0, 4).join(" | ")}`);
      });
    } finally { net.hold = 0; bulletinIn(); await p.ctx.close().catch(() => {}); }
  }
  bulletinIn();

  for (const [sport, lang, re] of [["ski", "", /^Weather models' estimate, read \d+:\d\d [ap]\.m\.$/], ["hike", "fr", /^Estimation des modèles météo, lue à \d+ h( \d+)?$/]].filter((x) => SPORTS.includes(x[0]))) {
    const p = await open(sport, lang), { page } = p;
    try {
      await see(page, 50.1, -122.9, 12);
      await step(p, sport, `Today, open: the card says when its weather was read${lang ? " (French)" : ""}`, async () => {
        await page.evaluate((s) => window.tfTodaySport.open(s), sport);
        await page.waitForFunction(() => { const e = document.querySelector(".tdy.open .tdy-here"); return e && !e.querySelector(".tdy-wait") && e.textContent.trim(); }, null, { timeout: 20_000 });
        // The lines in view that could say it, once the page's French is in.
        const line = () => page.evaluate(() => [...document.querySelectorAll(".tdy.open .tdy-read, .tdy.open .tdy-sum")].filter((e) => e.offsetParent).map((e) => e.textContent.replace(/[\u00a0\u202f]/g, " ").trim()).join(" / "));
        let t = await line();
        for (let i = 0; i < 20 && !re.test(t); i++) { await wait(100); t = await line(); }
        if (!re.test(t)) throw new Error(`by the numbers: "${t.slice(0, 120)}"`);
        // Closed again: two places' numbers can be the same in the made-up weather, which the "twice on screen" check counts.
        await page.evaluate(() => { const b = document.querySelector(".tdy.open [aria-expanded=true]"); if (b) b.click(); });
        if (await page.evaluate(() => !!document.querySelector(".tdy.open"))) throw new Error("the Today card didn't close");
      });
    } finally { await p.ctx.close().catch(() => {}); }
  }

  if (SPORTS.includes("mtb")) {
    const p = await open("mtb"), { page } = p;
    try {
      await step(p, "mtb", "Loam colours: the Key says it is reading, then when the soil and snow were read", async () => {
        await page.route("**/data/loam-now.json*", (r) => r.fulfill({ status: 404, body: "" }));
        net.hold = 1500;
        await page.setViewportSize({ width: 360, height: 740 });
        await see(page, 49.72, -123.13, 13);
        await page.waitForFunction(() => window.tfAllCount ? window.tfAllCount() : true, null, { timeout: 15_000 }).catch(() => {});
        await wait(1500);
        await page.evaluate(() => { const b = document.querySelector(".legend [data-c=loam]"); b.click(); });
        await page.waitForFunction(() => /Reading/.test((document.getElementById("keyBusy") || {}).textContent || ""), null, { timeout: 5000 }).catch(() => { throw new Error("grey trails while the loam is read, and nothing on the map says so"); });
        // Its button must not grow over "Search this area", also on a 360 px phone.
        const gap = await page.evaluate(() => { const a = document.getElementById("searchArea"); a.hidden = false; return Math.round(a.getBoundingClientRect().left - document.getElementById("keyBusy").closest("details").getBoundingClientRect().right); });
        if (gap < 4) throw new Error(`the Key's button is ${-gap} px over Search this area`);
        // Moved while it reads: the new view's grey trails say so too, until they have their colour.
        net.hold = 1500;
        await see(page, 50.12, -122.96, 13); await wait(700);
        if (!(await page.evaluate(() => /Reading/.test(document.getElementById("keyBusy").textContent)))) throw new Error("moved while the loam is read: the new view's grey trails say nothing");
        net.hold = 0;
        await page.waitForFunction(() => !document.getElementById("keyBusy").textContent, null, { timeout: 15_000 });
        await page.evaluate(() => document.getElementById("keyBusy").closest("summary").click());
        const t = await page.waitForFunction(() => { const r = document.getElementById("keyRead"); return r && !r.hidden && !document.getElementById("keyBusy").textContent && r.innerHTML.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(); }, null, { timeout: 15_000 }).then((r) => r.jsonValue(), () => "");
        if (!/Soil: Open-Meteo, read .*\d+:\d\d/.test(t) || !/Snow: .*read .*\d+:\d\d/.test(t)) throw new Error(`the Key's reading times: "${t}"`);
        await page.evaluate(() => document.querySelector(".legend [data-c=diff]").click());
        if (await page.evaluate(() => !document.getElementById("keyRead").hidden)) throw new Error("the loam's reading times stay in the Key with Difficulty colours");
      });
    } finally { net.hold = 0; await p.ctx.close().catch(() => {}); }
  }
}
