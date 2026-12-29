// A new person's first look (alex 2026-12-28: "is the app easy to use for humain?", "is it intuitive to use?").
// Called by scripts/phone-test.mjs with its own helpers: firstLookCheck({ phone, step, SITE, wait, SPORTS }).
// Every sport was walked through at iPhone size as a phone that never had the app; each step below fails before its fix:
//  - Hunting: the first card's "Rules here" filled the spot's card with the sheet still down: nothing seemed to happen.
//  - Fishing: "See them" opened the Fish page past the waters it named; the card didn't come when the river and
//    stocking files were slower than the page (asked once), and didn't say when the rivers were read.
//  - MTB: the first card named two sources, with no space before the first ("(estimate)Environment Canada").
//  - Adventure moto: the Key named ferries and road reports, with the road colours (most of the map) folded away; Save
//    in Your bike was a long scroll down.
//  - Skiing's Winter button was behind the first card.
//  - A one-time tip lay over Offline maps' box; the bar that pulls the Map tab's sheet up was white on cream.

export async function firstLookCheck(h) {
  const { phone, step, SITE, wait, SPORTS } = h;
  async function open({ ctx, page }, sport, init, cut) {
    // A phone that never had the app: phone()'s own setting would count as used before, and no welcome would come. Taken
    // away on every load until the welcome is done, as phone-test.mjs's own new-phone steps do.
    await ctx.addInitScript(() => { try { if (!localStorage.getItem("tf:welcomed")) localStorage.removeItem("tf:todayAuto"); } catch {} });
    if (init) await ctx.addInitScript(init);
    if (cut) await page.route(cut, () => {});   // never answers
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
    await page.waitForSelector("dialog.welc[open]", { timeout: 8000 });
    // 15 s, not 4: Continue switches sport behind the welcome, and CI's slow WebKit was busy with Hunting's zones for over
    // 4 s before it took the next tap (2026-12-29). Speed isn't tested here: speed-check.mjs times the sport switches.
    for (const b of [`[data-sport=${sport}]`, "[data-cont]", "[data-loc]"]) await page.locator("dialog.welc " + b).click({ timeout: 15_000 });
  }
  // The welcome is part of the step: a welcome that fails says so, with a picture, and the other sports still run.
  const run = async (sport, init, name, fn, cut) => {
    if (!SPORTS.includes(sport)) return;
    const p = await phone();
    try { await step(p, sport, name, async () => { await open(p, sport, init, cut); return fn(p.page); }); } finally { await p.ctx.close().catch(() => {}); }
  };
  const card = (page) => page.waitForSelector("#fwCard:not([hidden])", { timeout: 20_000 });
  // How much of an element shows between the top of the screen and the tabs, in px.
  const shows = (page, sel) => page.evaluate((sel) => { const e = document.querySelector(sel); if (!e || !e.offsetHeight) return 0; const r = e.getBoundingClientRect(), P = document.getElementById("panel").getBoundingClientRect(), bar = document.getElementById("tabbar").getBoundingClientRect().top;
    return Math.round(Math.min(r.bottom, bar) - Math.max(r.top, P.top)); }, sel);

  await run("hunt", null, "First card: Rules here brings the spot's card into view", async (page) => {
    await card(page);
    await page.locator("#fwGo").click({ timeout: 4000 });
    await page.waitForFunction(() => { const c = document.getElementById("hnSpot"); return c && !c.hidden; }, null, { timeout: 8000 });
    await wait(1500);
    const px = await shows(page, "#hnSpot");
    if (px < 150) throw new Error(`the spot's card shows ${px} px after Rules here`);
  });

  // The waters come after the card first asks for them, as on a slow signal.
  const late = () => { let n = 0; const t = setInterval(() => { const T = window.tfFish && window.tfFish.trip; if (!T || !T.todayTop) return; clearInterval(t); const f = T.todayTop.bind(T);
    T.todayTop = (...a) => { if (++n < 5) return null; const r = f(...a); if (r && r.list && r.list[0]) r.list[0].at = "2026-12-28T20:00:00Z"; return r; }; }, 20); };
  await run("fish", late, "First card comes with slow files, and See them opens on the waters it names", async (page) => {
    await card(page);
    const name = await page.locator("#fwCard .fw-w b").first().innerText(), src = await page.locator("#fwCard .fw-s").innerText();
    if (!/, read .*\d{1,2}:\d\d/.test(src)) throw new Error(`the card doesn't say when the rivers were read: "${src}"`);
    await page.locator("#fwGo").click({ timeout: 4000 });
    await wait(1500);
    const px = await shows(page, "#fsToday .fs-top li");
    if (px < 25) throw new Error(`the first water (${name}) shows ${px} px after See them`);
  });

  // The regulations never answer: which BC waters are closed today isn't known, so the card names none of them.
  await run("fish", null, "The first card names no water whose closed-today check isn't in", async (page) => {
    const r = await page.waitForFunction(() => { const T = window.tfFish && window.tfFish.trip, a = T && T.todayTop && T.todayTop(6); return a && a.list.length ? { all: a.list.map((x) => x.name), card: T.todayTop(6, true).list.map((x) => x.name) } : null; }, null, { timeout: 20_000 }).then((h) => h.jsonValue());
    if (r.card.length) throw new Error(`unchecked waters go on the card: ${r.card.join(", ")}`);
  }, /bc-?regs[^/]*\.json/);

  // The weather is cut off in this test: the Today line is written in, as index.html's mtbNow writes it.
  const line = () => setInterval(() => { const p = document.getElementById("peekToday"); if (p && document.getElementById("fwCard") == null) { p.innerHTML = '<span><b>Snow likely on the trails</b></span><span>About 20 cm here (estimate)<small class="now-src">Environment Canada, 3:10 p.m.</small></span>'; p.hidden = false; } }, 50);
  await run("mtb", line, "First card names one source, on its own line", async (page) => {
    await card(page);
    const r = await page.evaluate(() => { const c = document.getElementById("fwCard"), s = c.querySelector(".now-src"); return { text: c.innerText.replace(/\s+/g, " "), two: !!(s && c.querySelector(".fw-s")), own: s && getComputedStyle(s).display === "block" }; });
    if (r.two || !r.own) throw new Error(`the card reads "${r.text.slice(0, 200)}"`);
  });

  await run("moto", null, "The Key shows the road colours at once; Save in Your bike is in view", async (page) => {
    await card(page);
    await page.locator(".mt-keybtn").click({ timeout: 8000 });
    const sec = '.mt-keybox details[data-k="Forest roads"]', isOpen = () => page.evaluate((s) => { const d = document.querySelector(s); return !!d && d.open; }, sec);
    if (!(await isOpen())) throw new Error("the Key opens with the road colours folded away");
    await page.locator(`${sec} > summary`).click({ timeout: 4000 });   // folded by the rider: it stays folded
    await wait(200);
    await page.locator(".mt-keybtn").click(); await page.locator(".mt-keybtn").click();
    if (await isOpen()) throw new Error("the road colours unfold again after the rider folded them");
    await page.locator(".mt-keybtn").click();
    await page.locator("#fwGo").click({ timeout: 4000 });
    await page.waitForSelector("#mtBikeDlg[open] [data-save]", { timeout: 6000 });
    const r = await page.evaluate(() => { const b = document.querySelector("#mtBikeDlg [data-save]").getBoundingClientRect(), d = document.getElementById("mtBikeDlg").getBoundingClientRect(); const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return { in: b.top >= d.top && b.bottom <= d.bottom + 1 && b.bottom <= innerHeight, hit: !!(e && e.closest("[data-save]")) }; });
    if (!r.in || !r.hit) throw new Error("Save isn't in view when Your bike opens");
    // Only a kind picked: its own tank, not the Mid ADV's (the range came out almost twice too long); typed numbers stay.
    const tank = () => page.evaluate(() => +document.getElementById("mtTank").value);
    await page.locator("#mtTypes [data-type=enduro]").click({ timeout: 4000 });
    if ((await tank()) !== 8.5) throw new Error(`a plated enduro's tank reads ${await tank()} litres`);
    await page.locator("#mtTank").fill("12");
    await page.locator("#mtTypes [data-type=big]").click({ timeout: 4000 });
    if ((await tank()) !== 12) throw new Error("picking a kind wrote over the tank the rider typed");
  });

  await run("ski", null, "The first card covers no button; no tip over Offline maps; the sheet's bar can be seen", async (page) => {
    await wait(1500);
    const c = await page.evaluate(() => {
      const cv = document.createElement("canvas"); cv.width = cv.height = 1; const g = cv.getContext("2d", { willReadFrequently: true });
      const lum = (cs) => { g.clearRect(0, 0, 1, 1); for (const x of cs) { g.fillStyle = x; g.fillRect(0, 0, 1, 1); } const v = [...g.getImageData(0, 0, 1, 1).data].slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
      const P = document.getElementById("panel"), bg = getComputedStyle(P).backgroundColor, bar = getComputedStyle(document.getElementById("sheetToggle"), "::before").backgroundColor;
      const a = lum([bg]), b = lum([bg, bar]); return { bare: P.classList.contains("sheet-bare"), ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };
    });
    if (!c.bare) throw new Error("the Map tab's sheet isn't down after the welcome");
    if (c.ratio < 3) throw new Error(`the sheet's bar has a contrast of ${c.ratio.toFixed(1)} on the sheet`);
    await card(page);   // Skiing's Winter button sat behind it
    await wait(1200);
    const under = await page.evaluate(() => { const top = document.getElementById("fwCard").getBoundingClientRect().top; return [...document.querySelectorAll("#map3d .maplibregl-ctrl-bottom-right button, #map3d .maplibregl-ctrl-bottom-right select, #locate, .sk-key")].filter((e) => e.offsetHeight && e.getBoundingClientRect().bottom > top + 1).map((e) => e.id || e.textContent.trim().slice(0, 20)); });
    if (under.length) throw new Error(`the first card covers: ${under.join(", ")}`);
    await page.evaluate(() => { if (window.tfFirstWin && window.tfFirstWin.on) window.tfFirstWin.close(); });
    await page.locator("#tabbar [data-nav=saved]").click({ timeout: 8000 });
    await page.locator("#panel #offlineBtn, #panel [data-hub=offline]").locator("visible=true").first().click({ timeout: 6000 });
    await page.waitForFunction(() => { const o = document.querySelector(".offline-card"); return o && o.offsetHeight > 100; }, null, { timeout: 8000 });
    await wait(500);
    const over = await page.evaluate(() => { document.querySelectorAll("#tfTip").forEach((x) => x.remove()); return window.tfTips.show(); });
    if (over) throw new Error("a tip shows over Offline maps' box");
  });
}
