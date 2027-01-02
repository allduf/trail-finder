// Where to ride today: choose the place, and the snow lines (alex 2026-12-30, on a computer in Whistler: "If I want to go
// ride in Pemberton or Squamish, how do I let the app know?", with a screenshot where each area said "Likely under snow"
// twice, the snow had no time, and its dark blue was hard to read on the dark card).
// Called by scripts/phone-test.mjs with its own helpers. Trails, snow and the place search are stand-ins.
import { readFileSync } from "node:fs";
import { BUILT } from "./card-check.mjs";

export async function rideWhereCheck({ phone, step, SITE, SPORTS }) {
  if (!SPORTS.includes("mtb")) return;
  const json = (r, body, status = 200) => r.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
  const p = await phone(), { page } = p;
  await page.route((u) => /localhost|127\.0\.0\.1/.test(u.hostname) && BUILT.test(u.pathname), (r) => json(r, {}, 404));
  await p.ctx.addInitScript(() => { try { localStorage.setItem("tf:sport", JSON.stringify("mtb")); localStorage.setItem("tf:welcomed", "1"); } catch {} });
  let ready = false;
  const S = "mtbhunt", N = "Where to ride today: ";
  await step(p, S, N + "open the app", async () => {
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
    await page.waitForFunction(() => window.tfTodayOpen0 && window.tfToday && window.tfPlaceSearch && window.tfSnowReadAt && window.tfZoneTrails, null, { timeout: 30_000 });
    // One trail at each riding area, all under snow read 5 minutes ago; you are in Whistler.
    await page.evaluate(async () => {
      const W = window, areas = (await (await fetch("data/riding-areas.json")).json()).areas;
      document.documentElement.dataset.theme = "dark";
      W.__at = Date.now() - 5 * 60000; W.__src = "ec";
      W.tfToday.you = () => ({ lat: 50.1163, lng: -122.9574 });
      W.tfZoneTrails = async (z) => areas.filter((a) => a.zone === z).map((a, i) => ({ name: "Test " + a.name, c: a.c, ids: [9100000 + i], v: null }));
      W.tfLoamAt = async (pts) => pts.map(() => 56); W.tfLoamSoon = async (pts) => pts.map(() => null);
      W.tfSnowAt = async (pts) => pts.map((q) => 20 + Math.round(q[0] * 1000) % 50); W.tfFrostAt = async (pts) => pts.map(() => 0);
      W.tfSnowSrcAt = (pts) => pts.map(() => W.__src); W.tfSnowReadAt = (pts) => pts.map(() => W.__at);
      W.tfTodayOpen();
    });
    ready = true;
  }, 300);
  if (!ready) { await p.ctx.close(); return; }
  const settled = (name) => page.waitForFunction((n) => { const e = document.querySelector("#tdAreas .td-loam"); return document.getElementById("tdFrom").textContent.startsWith(n) && e && !/Checking/.test(e.textContent); }, name, { timeout: 10_000 });
  const first = () => page.$eval("#tdAreas .td-area b", (e) => e.textContent);

  await step(p, S, N + "snow said once, with its source and time, easy to read", async () => {
    await settled("From where you are");
    const r = await page.evaluate(() => {
      const lum = (c) => { const [a, b, d] = c.match(/[\d.]+/g).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * a + 0.7152 * b + 0.0722 * d; };
      const bg = lum(getComputedStyle(document.querySelector("dialog.today")).backgroundColor);
      const by = document.getElementById("tdSnowBy");
      return { by: !by || by.hidden ? "" : by.textContent, at: window.tfAsOf(window.__at),
        cards: [...document.querySelectorAll("#tdAreas .td-area")].map((e) => e.innerText),
        low: [".td-snow", ".td-frozen", ".td-warn"].map((q) => { const t = document.createElement("p"); t.className = q.slice(1); document.querySelector("#tdAreas .td-area").append(t); const l = lum(getComputedStyle(t).color); t.remove(); return [q, (Math.max(l, bg) + 0.05) / (Math.min(l, bg) + 0.05)]; }).filter((x) => x[1] < 4.5) };
    });
    const twice = r.cards.find((t) => (t.match(/too much snow to ride|snow likely on the trails|under snow/gi) || []).length !== 1 || !/up to about \d+ cm/i.test(t));
    if (!r.cards.length || twice != null) throw new Error(`an area doesn't say its snow once: "${twice}"`);
    if (/\.\.$/.test(r.by)) throw new Error(`the snow line ends in two periods: "${r.by}"`);
    if (!/Environment Canada snow analysis, an estimate/.test(r.by) || !r.by.includes(`read ${r.at}`)) throw new Error(`the snow line has no source or time: "${r.by}"`);
    if (r.low.length) throw new Error(`hard to read on the dark card: ${r.low.map(([q, c]) => `${q} ${c.toFixed(1)}:1`).join(", ")}`);
  }, 0);

  await step(p, S, N + "tap Squamish, then Pemberton, then Near me", async () => {
    for (const [name, from, zone] of [["Squamish", "From Squamish,", "sqm"], ["Pemberton", "From Pemberton,", "pem"], ["Near me", "From where you are,", "wh"]]) {
      const t0 = Date.now();
      await page.locator("#tdWhere button", { hasText: name }).click();
      await settled(from);
      const ms = Date.now() - t0, area = await first();
      const ok = await page.evaluate(async ([n, z]) => (await (await fetch("data/riding-areas.json")).json()).areas.some((a) => a.name === n && a.zone === z), [area, zone]);
      if (!ok) throw new Error(`${name}: the first area is ${area}`);
      const on = await page.$$eval('#tdWhere [aria-pressed="true"]', (l) => l.map((b) => b.textContent));
      if (on.join() !== name) throw new Error(`${name} picked, but ${on.join(" and ") || "nothing"} is marked`);
      // Squamish listed the North Shore's trails, 36 km away, before a picked town looked 25 km around it.
      const far = await page.$$eval("#tdAreas .td-area header small", (l) => Math.max(...l.map((x) => parseInt(x.textContent, 10))));
      if (name !== "Near me" && far > 25) throw new Error(`${name}: an area ${far} km away is listed`);
      if (ms > 2000) throw new Error(`${name} took ${ms} ms (2 s at most)`);
    }
  }, 0);

  await step(p, S, N + "type any other place; it stays when the window opens again", async () => {
    await page.click("#tdWhere [data-other]");
    await page.fill("#tdOther input", "Kamloops");
    await page.locator("#tdOther .ps-hits button", { hasText: "Kamloops" }).first().click({ timeout: 10_000 });
    await settled("From Kamloops,");
    await page.click("dialog.today [data-x]");
    const c0 = await page.evaluate(() => { const c = window.tfLeaflet.getCenter(); window.tfTodayOpen(); return [c.lat, c.lng]; });
    await settled("From Kamloops,");
    const on = await page.$eval('#tdWhere [aria-pressed="true"]', (b) => b.textContent);
    if (on !== "Kamloops") throw new Error(`opened again: ${on} is marked`);
    if (Math.abs(c0[0] - 50.67) < 0.3) throw new Error("picking a place moved the map");
  }, 0);

  // Code review 2026-12-30: a picked town had no button once it wasn't among the nearest, a typed town got a second button
  // of the same name, and a location that came late left the buttons on the map's towns.
  await step(p, S, N + "the buttons follow where you are, and always show the picked place once", async () => {
    const btns = () => page.$$eval("#tdWhere button", (l) => l.map((b) => (b.getAttribute("aria-pressed") === "true" ? "*" : "") + b.textContent));
    const reopen = (you) => page.evaluate((y) => { document.querySelector("dialog.today").close(); window.tfToday.you = () => y; window.tfTodayOpen(); }, you);
    await page.locator("#tdWhere button", { hasText: "Squamish" }).click();
    await reopen({ lat: 50.67, lng: -120.33 });
    await settled("From Squamish,");
    let l = await btns();
    if (l.filter((x) => x === "*Squamish").length !== 1 || l.filter((x) => /Kamloops/.test(x)).length !== 1) throw new Error(`in Kamloops with Squamish picked: ${l.join(", ")}`);
    await page.locator("#tdWhere button", { hasText: "Near me" }).click();
    await page.evaluate(() => { navigator.geolocation.getCurrentPosition = (ok) => setTimeout(() => ok({ coords: { latitude: 50.67, longitude: -120.33 } }), 300); window.tfLeaflet.setView([50.1163, -122.9574], 12, { animate: false }); });
    await reopen(null);
    await page.focus("#tdWhere [data-other]");
    await settled("From where you are,");
    if (!(await page.evaluate(() => document.activeElement.matches("#tdWhere [data-other]")))) throw new Error("the late location took the keyboard's place off Other place");
    l = await btns();
    if (!l.includes("Kamloops") || !l.includes("Sun Peaks")) throw new Error(`the location came late, in Kamloops: ${l.join(", ")}`);
    await page.evaluate(() => { window.tfToday.you = () => ({ lat: 50.1163, lng: -122.9574 }); });
  }, 0);

  // alex 2026-12-30: "Is the proposed location different for every user?" Halifax was offered Fredericton and Québec's
  // resorts, Edmonton was offered Calgary and Golden: the list held only 23 towns, and any distance counted as near.
  await step(p, S, N + "the towns offered are near you, all across Canada", async () => {
    const read = (f) => readFileSync(new URL("../../" + f, import.meta.url), "utf8"), bad = [];
    const towns = [...read("status.js").matchAll(/\["([^"]+)",\s*([\d.]+),\s*(-[\d.]+)\]/g)].map((m) => [m[1], +m[2], +m[3]]);
    const km = (a, b) => Math.hypot((a[1] - b[1]) * 111.32 * Math.cos((a[0] * Math.PI) / 180), (a[0] - b[0]) * 110.57);
    for (const a of JSON.parse(read("data/riding-areas.json")).areas) if (!towns.some((t) => km([t[1], t[2]], a.c) <= 25)) bad.push(`${a.name} has no town within 25 km in status.js TOWNS`);
    for (const [where, lat, lng, want] of [["Halifax", 44.65, -63.57, "Halifax,Bridgewater,Ski Wentworth"], ["Edmonton", 53.55, -113.47, "Edmonton"], ["Kelowna", 49.888, -119.496, "Kelowna,Big White,Penticton,Vernon"], ["St. John's", 47.56, -52.71, ""]]) {
      await page.evaluate((y) => { document.querySelector("dialog.today").close(); window.tfToday.you = () => y; window.tfTodayOpen(); }, { lat, lng });
      const got = (await page.$$eval("#tdWhere [data-p]", (l) => l.map((b) => b.textContent))).filter((x) => x !== "Near me" && x !== "Kamloops").join();   // Kamloops: typed in above
      if (got !== want) bad.push(`in ${where} the towns are "${got}", not "${want}"`);
    }
    await page.evaluate(() => { document.querySelector("dialog.today").close(); window.tfToday.you = () => ({ lat: 50.1163, lng: -122.9574 }); window.tfTodayOpen(); });
    await settled("From where you are,");
    if (bad.length) throw new Error(bad.slice(0, 5).join("; "));
  }, 0);

  // Two sources at once: the line above names both, and the areas read from the model say so.
  await step(p, S, N + "two snow sources are said once, and noted on the areas", async () => {
    await page.evaluate(() => { let i = 0; window.tfSnowSrcAt = (pts) => { i = 0; return pts.map(() => (i++ % 2 ? "ec" : "om")); }; window.tfSnowReadAt = (pts) => pts.map((_, k) => (k % 2 ? window.__at : window.__at - 864e5)); });
    await page.locator("#tdWhere button", { hasText: "Near me" }).click();
    await settled("From where you are,");
    const r = await page.evaluate(() => ({ by: document.getElementById("tdSnowBy").textContent, want: `Snow: Environment Canada snow analysis, an estimate, read ${window.tfAsOf(window.__at)} · Open-Meteo snow depth where noted, an estimate, read ${window.tfAsOf(window.__at - 864e5)}`, t: [...document.querySelectorAll("#tdAreas .td-snow")].map((e) => e.textContent) }));
    const om = r.t.filter((t) => /\(Open-Meteo\)$/.test(t)).length;
    if (r.by !== r.want || !om || om === r.t.length) throw new Error(`sources: "${r.by}", ${om} of ${r.t.length} areas noted`);
  }, 0);

  // alex 2027-01-01, a recording in Whistler: "I want to go ride tomorrow" answered "Loops near me tomorrow" with only
  // Emerald, Lost Lake, Rainbow, Westside and Cheakamus, all under snow; the first opened on "no loop is suggested
  // today", under two rows of length buttons. "It only propose me spots that there is to much snow to bike", and
  // "We can say when there is 15cm or more on the ground we can't ride".
  // Stand-ins: three blue trails at each riding area; tomorrow 40 cm within 60 km of Whistler, 3 cm further away.
  const ask = (q, near, far) => page.evaluate(async ([q, near, far]) => {
    const W = window, areas = (await (await fetch("data/riding-areas.json")).json()).areas, you = [50.1163, -122.9574];
    const km = (a, b) => Math.hypot((a[1] - b[1]) * 111.32 * Math.cos((a[0] * Math.PI) / 180), (a[0] - b[0]) * 110.57);
    document.querySelectorAll("dialog[open]").forEach((d) => d.close());
    W.tfToday.you = () => ({ lat: you[0], lng: you[1] });
    W.tfZoneTrails = async (z) => areas.filter((a) => a.zone === z).flatMap((a, i) => [0, 1, 2].map((k) => ({ name: `Test ${k} ${a.name}`, c: [a.c[0] + k * 0.002, a.c[1]], ids: [9200000 + i * 3 + k],
      lvl: "blue", m: 900, off: true, cat: "mtb", geom: [[a.c[0] + k * 0.002, a.c[1]], [a.c[0] + k * 0.002, a.c[1] + 0.012]] })));
    W.__days = [];
    W.tfLoamDay = async (pts, d) => { W.__days.push(d); return pts.map((q) => ({ v: 55, snow: km(q, you) <= 60 ? near : far, frozen: false, days: 3 })); };
    W.tfSnowAt = async (pts) => pts.map(() => 0);   // now: none. Only tomorrow's estimate may count.
    W.tfSnowSrcAt = (pts) => pts.map(() => "ec"); W.tfSnowReadAt = (pts) => pts.map(() => W.__at); W.tfLoamAsOf = (pts) => pts.map(() => null);
    localStorage.setItem("tf:aiOk", JSON.stringify({ ok: false, at: Date.now() }));   // the words are read on the phone
    W.tfAsk.open(q);
    const out = () => document.querySelector("dialog[open] .ask-out"), chips = () => [...document.querySelectorAll("dialog[open] .ask-areas button")];
    const loops = () => { const b = document.querySelector("dialog[open] .ask-loops"); return b && !/Building loops/.test(b.textContent) && b.querySelector(".lp-loops") ? b : null; };
    const looking = () => /Looking for the nearest/.test((out() || { textContent: "" }).textContent);   // the areas further away are still being read
    for (let k = 0; k < 120 && (looking() || (!(chips().length && loops()) && !document.querySelector("dialog[open] .ask-out .ask-list, dialog[open] .ask-out [data-less]"))); k++) await new Promise((ok) => setTimeout(ok, 250));
    const line = () => (document.querySelector("dialog[open] .ask-aline") || { textContent: "" }).textContent.replace(/\s+/g, " ").trim();
    const t = new Date(); t.setDate(t.getDate() + 1);
    const r = { all: out() ? out().innerText.replace(/\s+/g, " ").slice(0, 300) : "", lead: [...document.querySelectorAll("dialog[open] .ask-out .ask-warn")].map((x) => x.textContent).join(" "),
      chips: chips().map((b) => ({ name: b.textContent.trim(), snowed: b.dataset.snowed === "1", km: Math.round(km((areas.find((a) => b.textContent.trim() === a.name) || { c: you }).c, you)) })),
      line0: line(), src: [...document.querySelectorAll("dialog[open] .ask-out .ask-note")].map((x) => x.textContent).find((x) => /^Snow is an estimate/.test(x)) || "",
      at: W.tfAsOf(W.__at), days: [...new Set(W.__days)].join(), tomorrow: `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}` };
    const sn = chips().find((b) => b.dataset.snowed === "1");
    if (sn) {
      sn.click();
      const box = () => document.querySelector("dialog[open] .ask-loops .lp-loops");
      for (let k = 0; k < 80 && !(box() && /no loop is suggested|lp-list/.test(box().innerHTML)); k++) await new Promise((ok) => setTimeout(ok, 250));
      const w = document.querySelector("dialog[open] .ask-loops .lp-want");
      Object.assign(r, { line1: line(), box: box() ? box().innerText.replace(/\s+/g, " ") : "", want: !!w && !w.hidden && w.getClientRects().length > 0 });
    }
    return r;
  }, [q, near, far]);
  await step(p, S, "Ask, ride tomorrow with snow near you: the nearest areas that read less snow come first", async () => {
    const r = await ask("a loop near me tomorrow", 40, 3), bad = [];
    if (!r.chips.length) throw new Error(`Ask gave no riding areas: "${r.all}"`);
    if (r.days !== r.tomorrow) bad.push(`the snow was read for ${r.days || "no day"}, not tomorrow (${r.tomorrow})`);
    if (!/Likely too much snow to ride near you tomorrow: 15 cm or more on most trails \(estimate\)\. The nearest riding areas that read less snow come first\./.test(r.lead)) bad.push(`the answer doesn't lead with the snow: "${r.lead}"`);
    if (r.chips[0].snowed || r.chips[0].km <= 60) bad.push(`the first area is ${r.chips[0].name}, ${r.chips[0].km} km away${r.chips[0].snowed ? ", marked as snowy" : ""}`);
    const firstSnow = r.chips.findIndex((c) => c.snowed);
    if (firstSnow < 0 || r.chips.slice(firstSnow).some((c) => !c.snowed)) bad.push(`the snowy areas aren't marked, or aren't last: ${r.chips.map((c) => c.name + (c.snowed ? " (snow)" : "")).join(", ")}`);
    if (!/^About 3 cm of snow at its middle tomorrow \(estimate\) · \d+ km away$/.test(r.line0)) bad.push(`the first area's line reads "${r.line0}"`);
    if (!r.src.includes("the Environment Canada snow analysis, with the weather model's change for the days ahead") || !r.src.includes(`read at ${r.at.replace(/\.$/, "")}`) || /\.\.$/.test(r.src)) bad.push(`the snow has no source or time: "${r.src}"`);
    if (!/^Likely too much snow to ride tomorrow: 3 of 3 trails at 15 cm or more, up to about 40 cm \(estimate\) · /.test(r.line1 || "")) bad.push(`a snowy area's line reads "${r.line1}"`);
    if (!/likely have too much snow to ride tomorrow \(estimate\), so no loop is suggested\./.test(r.box || "") || /\bnow\b|\btoday\b/.test(r.box || "")) bad.push(`asked for tomorrow, the snowy area's loops read "${(r.box || "").slice(0, 200)}"`);
    if (r.want) bad.push("the Distance and Time buttons show with no loop to fit them");
    if (bad.length) throw new Error(bad.join("; "));
  }, 0);
  await step(p, S, "Ask, ride tomorrow: under 15 cm of snow near you, the nearest areas stay first", async () => {
    const r = await ask("a loop near me tomorrow", 10, 3), bad = [];
    if (!r.chips.length) throw new Error(`Ask gave no riding areas: "${r.all}"`);
    if (/too much snow/i.test(r.lead + r.line0) || r.chips.some((c) => c.snowed)) bad.push(`10 cm reads as too much snow: "${r.lead}" "${r.line0}"`);
    if (r.chips[0].km > 45) bad.push(`the first area is ${r.chips[0].name}, ${r.chips[0].km} km away`);
    if (bad.length) throw new Error(bad.join("; "));
  }, 0);
  // alex's own words, read on the phone, give a list of trails: it says the snow first and leads to the areas.
  await step(p, S, "Ask, alex's words \"I want to go ride tomorrow\": snow said first, one tap to areas that read less", async () => {
    await ask("I want to go ride tomorrow", 40, 3);
    const r = await page.evaluate(async () => {
      const out = document.querySelector("dialog[open] .ask-out"), b = out && out.querySelector("[data-less]");
      const r = { lead: out ? [...out.querySelectorAll(".ask-warn")].map((x) => x.textContent).join(" ") : "", btn: b ? b.textContent : "", first: out ? (out.querySelector("li, .ask-list button") || { textContent: "" }).textContent.replace(/\s+/g, " ") : "" };
      if (b) { b.click(); for (let k = 0; k < 80 && (!/Riding areas near/.test(out.textContent) || /Looking for the nearest/.test(out.textContent)); k++) await new Promise((ok) => setTimeout(ok, 250)); r.areas = out.innerText.replace(/\s+/g, " ").slice(0, 400); }
      document.querySelectorAll("dialog[open]").forEach((d) => d.close());
      return r;
    });
    const bad = [];
    if (!/Likely too much snow to ride on these trails tomorrow: 15 cm or more \(estimate\)\./.test(r.lead) || !/Riding areas that read less snow tomorrow/.test(r.btn)) bad.push(`the list doesn't lead with the snow: "${r.lead}" "${r.btn}" "${r.first.slice(0, 120)}"`);
    if (!/Likely too much snow to ride, about 40 cm \(estimate\) tomorrow/.test(r.first)) bad.push(`a trail under 40 cm reads "${r.first.slice(0, 160)}"`);
    if (!/Riding areas near you Likely too much snow to ride near you tomorrow.{0,120}come first\. .{0,60}About 3 cm of snow at its middle tomorrow/i.test(r.areas || "")) bad.push(`the areas answer reads "${r.areas}"`);
    if (bad.length) throw new Error(bad.join("; "));
  }, 0);
  await p.ctx.close();
}
