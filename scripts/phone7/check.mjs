// Deep phone test, round 7 (Friday tests, 2027-01-01): the checks that need the real page.
// Called by scripts/phone-test.mjs with its own helpers: phone7Check({ phone, step, SITE, wait, SPORTS }).
// What the test found on the live site, each step below failing before its fix:
//  - Every sport: the hint in the search box was cut on a phone 360 to 393 px wide ("Search or ask a questi", in French
//    "Chercher ou demand"), in Adventure moto and in Where to ride today too. 360 px is the narrowest phone we test.
//  - Where to ride today: under "Ground likely frozen" the snow line came first, so "19 of 36 trails now" had lost its headline.
//  - In French, the Sport button's "Randonnée" ran past both its edges, and "Chercher dans cette zone" sat under the Key.
//  - Fire: "checked 10:35 a.m.. Their bans page", two periods in a row.
// (The French wordings found in the same round are in scripts/i18n/samples-phone-round7.txt.)

export async function phone7Check(h) {
  const { phone, step, SITE, wait, SPORTS } = h;
  const TAB = { mtb: "mtb", ski: "ski", hunt: "hunt", fish: "fish", hike: "hike", moto: "moto" };
  async function open(lang) {
    const p = await phone(), { page } = p;
    await page.addInitScript((l) => { try { localStorage.setItem("tf:lang", l); } catch {} }, lang);
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(300);
    await page.keyboard.press("Escape").catch(() => {});
    return p;
  }
  // The search boxes now on screen whose hint is wider than the room left for it.
  const cutHints = (page, sel) => page.evaluate((sel) => {
    const seen = [], x = document.createElement("canvas").getContext("2d");
    for (const i of document.querySelectorAll(sel)) {
      if (!i.placeholder || !i.clientWidth) continue;
      const c = getComputedStyle(i), room = i.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight);
      x.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
      seen.push({ hint: i.placeholder, need: Math.ceil(x.measureText(i.placeholder).width), room: Math.floor(room) });
    }
    return seen;
  }, sel);
  const SEARCH = "#trailQ, #skFind, .ps-in";

  for (const lang of ["en", "fr"]) {
    const p = await open(lang), { page } = p;
    try {
      await step(p, "cards", `Search hints and the Sport button's name fit a 360 px phone in every sport (${lang})`, async () => {
        const bad = [];
        for (const s of SPORTS.filter((s) => TAB[s])) {
          await page.evaluate((s) => { const el = document.getElementById("sport"); el.value = s; el.dispatchEvent(new Event("change")); }, s);
          await page.waitForFunction((s) => document.body.classList.contains("sport-" + s) || s === "mtb", s, { timeout: 15_000 });
          await page.evaluate(() => document.querySelectorAll("#tabbar [data-nav]")[1].click());
          // In French the hint is there in English for a moment: wait for its French.
          const ok = await page.waitForFunction(([sel, fr]) => { const a = [...document.querySelectorAll(sel)].filter((i) => i.placeholder && i.clientWidth); return a.length && (!fr || !a.some((i) => /search|town/i.test(i.placeholder))); }, [SEARCH, lang === "fr"], { timeout: 10_000 }).then(() => true, () => false);
          const seen = await cutHints(page, SEARCH);
          if (!ok) bad.push(`${s}: ${seen.length ? `still English: "${seen[0].hint}"` : "no search box on its tab"}`);
          const over = await page.evaluate(() => { const b = document.getElementById("sportMapBtn"), l = b.querySelector(".spb-l"); return l && l.scrollWidth > b.clientWidth - 2 ? `"${l.textContent}" is ${l.scrollWidth} px wide in a ${b.clientWidth} px button` : ""; });
          if (over) bad.push(`${s}: ${over}`);
          seen.filter((r) => r.need > r.room).forEach((r) => bad.push(`${s}: "${r.hint}" needs ${r.need} px, has ${r.room}`));
        }
        if (bad.length) throw new Error(bad.join("; "));
      });

      if (SPORTS.includes("mtb")) await step(p, "mtb", `Where to ride today: its town hint fits, frozen count under its headline (${lang})`, async () => {
        await page.evaluate(() => { const el = document.getElementById("sport"); el.value = "mtb"; el.dispatchEvent(new Event("change")); });
        // Stand-ins: every trail frozen, one in three under 1 cm of snow as well.
        await page.evaluate(() => {
          window.__tfKeep = [window.tfLoamAt, window.tfLoamSoon, window.tfSnowAt, window.tfFrostAt];
          window.tfLoamAt = async (pts) => pts.map(() => 56); window.tfLoamSoon = async (pts) => pts.map(() => null);
          window.tfSnowAt = async (pts) => pts.map((_, i) => (i % 3 ? 0 : 20)); window.tfFrostAt = async (pts) => pts.map(() => 2);
          window.tfTodayOpen();
        });
        try {
          const order = await page.waitForFunction(() => {
            const li = [...document.querySelectorAll("dialog.today[open] .td-area")].find((a) => !a.querySelector(".td-frozen").hidden && !a.querySelector(".td-snow").hidden && /Ground likely frozen|gelé/.test(a.querySelector(".td-loam").textContent));
            return li && [...li.querySelectorAll(".td-loam, .td-snow, .td-frozen")].map((e) => e.className).join(" ");
          }, null, { timeout: 20_000 }).then((r) => r.jsonValue());
          if (order !== "td-loam td-frozen td-snow") throw new Error(`under "Ground likely frozen" the lines come as: ${order}`);
          await page.evaluate(() => { const b = [...document.querySelectorAll("dialog.today button")].find((b) => /Other place|Autre endroit/.test(b.textContent)); if (!b) throw new Error("no Other place button"); b.click(); });
          await wait(300);
          const seen = await cutHints(page, "dialog.today .ps-in"), cut = seen.find((r) => r.need > r.room);
          if (!seen.length) throw new Error("no box to type a town");
          if (cut) throw new Error(`"${cut.hint}" needs ${cut.need} px, has ${cut.room}`);
        } finally {
          await page.evaluate(() => { [window.tfLoamAt, window.tfLoamSoon, window.tfSnowAt, window.tfFrostAt] = window.__tfKeep; });
          await page.keyboard.press("Escape").catch(() => {});
        }
      });

      if (SPORTS.includes("mtb")) await step(p, "mtb", `Search this area and the Key stand side by side (${lang})`, async () => {
        const r = await page.evaluate(async () => {
          document.querySelector("#tabbar [data-nav=map]").click();
          document.getElementById("searchArea").hidden = false;
          await new Promise((ok) => setTimeout(ok, 500));
          const key = [...document.querySelectorAll("button, summary")].find((e) => e.offsetWidth && /^\s*(Key|Légende)\s*$/.test(e.textContent)), a = document.getElementById("searchArea").getBoundingClientRect();
          if (!key || !a.width) return null;
          return { gap: Math.round(a.left - key.getBoundingClientRect().right), text: document.getElementById("searchArea").textContent };
        });
        if (!r) throw new Error("no Key or no Search this area on the map");
        if (r.gap < 4) throw new Error(`"${r.text}" is ${-r.gap} px under the Key`);
      });

      if (lang === "en") await step(p, "cards", "Fire: one period after the time it was checked", async () => {
        const txt = await page.evaluate(() => { const d = document.createElement("div"); d.innerHTML = window.tfPointInfo.fireHtml({ bans: [], fires: [], at: new Date().setHours(10, 35) }); return d.textContent; });
        if (!/checked 10:35/.test(txt)) throw new Error("the fire box doesn't say when it was checked");
        if (/\.\./.test(txt)) throw new Error(`two periods in a row: "${txt.slice(txt.indexOf("checked"), txt.indexOf("checked") + 40)}"`);
      });
    } finally { await p.ctx.close().catch(() => {}); }
  }
}
