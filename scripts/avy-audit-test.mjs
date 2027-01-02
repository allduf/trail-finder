// Avalanche cards, audit of 2026-12-25 (round 2, with a Fable second look): what it found, on the app's own page with a
// stand-in for the forecasts and a set clock. Fails when:
//  1. a phone on another time zone shows tomorrow's ratings as "Today" (10:30 Friday in B.C., phone on Tokyo time:
//     Saturday's ratings showed as today's, and Friday was gone), or crossing from Japan keeps Japan's day in Canada;
//  2. a problem's words list aspects the bulletin left out for a band, beside a rose that has them right;
//  3. Skiing left open in Japan stays on an expired bulletin after the new one is in the data file;
//  4. a card shows ratings without their issuer and issue time, or names Avalanche Canada for another issuer's;
//  5. the same bulletin with its aspects in another order (as Avalanche Canada's service gives them) reads as a new one;
//  6. an area with no forecast hides its bulletin's own words (Haines Pass: when forecasts resume);
//  7. the bell or the push job holds an old alert level for a paused area, or drops Japan's between two bulletins;
//  8. two riders' reports with the same sign count as the same information twice;
//  9. French: a problem's name in English on the card's words, or not Avalanche Canada's.
// 10. a bulletin flagged with a Special Public Avalanche Warning (its notifications, type "spaw") doesn't say so on the
//     card and This spot, or one without it does (monthly avalanche check 2027-01-01: 14 bulletins flagged one, the app
//     showed nothing).
// 11. Niseko's own report (scripts/niseko-avalanche.mjs) says its title twice: our heading, then its first line (phone
//     test 7, 2027-01-01).
// 12. Hiking's avalanche line shows a flagged bulletin's ratings without its Special Public Avalanche Warning (avalanche
//     audit 2027-01-01: 14 bulletins flagged one that night; Skiing's cards said so, a hike's line didn't).
// 13. "Today" ends at the phone's own midnight, not the forecast area's: a phone on another time zone, left on screen over
//     midnight in B.C., kept Friday's ratings as today's, or "the forecast is now for the next day" into that day (same
//     audit; Skiing list C2).
// 14. A problem's size reads "1.0-2.5" in English and "1-2,5" in French (same audit).
// 15. In dark mode the problem wheel reads backwards: the slopes named sink into the dark card and the others stand out
//     (screen check 2027-01-01).
// Run: node scripts/avy-audit-test.mjs (ROOT=<folder> for another copy); needs playwright and i18n-fr.js
// (node scripts/i18n/build.mjs). BROWSER=webkit uses Safari's engine, as the checks do. The "computer (website)" check runs it.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { doubleProblems, DOUBLES_ARGS } from "./doubles-check.mjs";
const pw = await import("playwright").catch(() => createRequire(import.meta.url)("playwright"));
const { [process.env.BROWSER || "chromium"]: engine } = pw.chromium ? pw : pw.default;
const root = process.env.ROOT || fileURLToPath(new URL("../", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/^\/+/, "") || "index.html", file = normalize(join(root, path));
  try { if (!file.startsWith(normalize(root)) || path.startsWith(".git")) throw 0; const b = await readFile(file); res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" }).end(b); } catch { res.writeHead(404).end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const SITE = `http://localhost:${server.address().port}/?nowelcome`;

const box = (s, w, n, e) => [s, w, s, e, n, e, n, w, s, w];
const ALL = ["n", "ne", "e", "se", "s", "sw", "w", "nw"];
const DAYS = [["2026-12-25", "Friday"], ["2026-12-26", "Saturday"], ["2026-12-27", "Sunday"]];
const days = (r) => r.map(([alp, tln, btl], i) => ({ date: DAYS[i][0], label: DAYS[i][1], alp, tln, btl }));
const fc = (o) => ({ url: "https://avalanche.ca/map", owner: "Avalanche Canada", issued: "2026-12-24T23:00:00Z", validUntil: "2026-12-25T23:00:00Z", tz: "America/Vancouver", highlights: "", confidence: "", summaries: {}, advice: [], problems: [], ...o });
const janDay = (date, id, r) => fc({ id: `jan-${id}`, title: "Hakuba", owner: "Japan Avalanche Network", tz: undefined, issued: `${date}T07:00:00+09:00`, validUntil: new Date(`${date}T22:00:00+09:00`).toISOString(), days: [{ date, label: date, alp: r, tln: r, btl: r }] });
const slab = { type: "Deep Persistent Slab", typeCode: "deeppersistentslab", aspects: ["n", "ne", "e"], elevations: ["alp", "tln"], ae: ["n_alp", "ne_alp", "e_alp", "n_tln"], likelihood: "possible", size: "1-3", comment: "" };
const file = (jan) => ({ builtAt: "2026-12-25T16:00:00Z", source: "test", season: "on", areas: [
  { id: "a-s2s", name: "Sea to Sky", rings: [box(49.3, -124, 50.7, -122)], forecast: fc({ id: "s2s", title: "Sea to Sky", days: days([[3, 3, 2], [4, 4, 3], [2, 2, 1]]) }) },
  { id: "a-chic", name: "Chic-Chocs", rings: [box(48.6, -67, 49.3, -65.5)], forecast: fc({ id: "chic", title: "Chic-Chocs", owner: "Avalanche Québec", tz: "America/New_York", advice: ["Test advice."], problems: [slab], days: days([[3, 2, 1], [3, 2, 1], [2, 1, 1]]) }) },
  { id: "a-haines", name: "Haines Pass", rings: [box(59.3, -137.2, 60, -136)], forecast: fc({ id: "haines", title: "Haines Pass", issued: "2026-12-09T23:00:00Z", validUntil: "2027-03-01T23:00:00Z", highlights: "Avalanche Canada will resume forecasting for Haines Pass on March 1.", days: [{ date: "2026-12-10", label: "Thursday", alp: 0, tln: 0, btl: 0 }] }) },
  { id: "jan-1", name: "Hakuba (Japan)", rings: [box(36.4, 137.5, 37, 138)], forecast: jan },
] });
const live = (order) => [{ id: "s2s", area: { id: "a-s2s", name: "Sea to Sky" }, owner: { value: "avalanche-canada", display: "Avalanche Canada" }, type: { value: "avalancheforecast" }, slug: "x", report: {
  id: "s2s", title: "Sea to Sky", timezone: "America/Vancouver", dateIssued: "2026-12-24T23:00:00Z", validUntil: "2026-12-25T23:00:00Z", highlights: "", summaries: [], terrainAndTravelAdvice: [], confidence: { rating: { display: "High" } },
  dangerRatings: [["considerable", "considerable", "moderate"], ["high", "high", "considerable"], ["moderate", "moderate", "low"]].map((r, i) => ({ date: { value: `2026-12-${25 + i}T00:00:00Z`, display: DAYS[i][1] }, ratings: Object.fromEntries(["alp", "tln", "btl"].map((b, k) => [b, { rating: { value: r[k], display: r[k] } }])) })),
  problems: [{ type: { value: "windslab", display: "Wind Slab" }, comment: "", data: { aspects: order.map((v) => ({ value: v })), elevations: [{ value: "alp" }], aspectElevations: [], likelihood: { value: "possible" }, expectedSize: { min: "1", max: "2" } } }] } }];

const bad = [], say = (ok, what) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) bad.push(what); };
const browser = await engine.launch();
async function scene(o, fn) {
  const ctx = await browser.newContext({ viewport: o.wide ? { width: 1440, height: 900 } : { width: 430, height: 932 }, isMobile: !o.wide, hasTouch: !o.wide, locale: o.fr ? "fr-CA" : "en-CA", timezoneId: o.tz || "America/Vancouver", serviceWorkers: "block" });
  await ctx.route("**/*", (r) => {
    const u = new URL(r.request().url());
    if (o.riders && /data\/avalanche-reports\.json$/.test(u.pathname)) return r.fulfill({ contentType: "application/json", body: JSON.stringify(o.riders) });
    if (u.hostname === "localhost") return /data\/avalanche\.json$/.test(u.pathname) ? r.fulfill({ contentType: "application/json", body: JSON.stringify(o.file) }) : r.continue();
    if (u.hostname === "api.avalanche.ca" && /products/.test(u.pathname)) { if (!o.live) return r.abort(); return r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(o.liveFr && /\/fr\//.test(u.pathname) ? o.liveFr : o.live) }); }
    return r.abort();
  });
  await ctx.addInitScript((fr) => {
    localStorage.setItem("tf:sport", '"ski"'); localStorage.setItem("tf:todayAuto", "false"); localStorage.setItem("tf:skiGuest", "true"); localStorage.setItem("tf:skiLayers2", '["tour"]'); localStorage.setItem("tf:avy", "true"); if (fr) localStorage.setItem("tf:lang", "fr");
  }, !!o.fr);
  const page = await ctx.newPage();
  page.move = async (at) => { await page.evaluate((c) => { window.tfLeaflet.setView(c, 11, { animate: false }); }, at); await page.waitForTimeout(700); };
  page.card = () => page.evaluate(() => document.getElementById("avCard").textContent.replace(/\s+/g, " ").trim());
  page.day = () => page.evaluate(() => (document.querySelector('#avCard .av-days [aria-pressed="true"]') || {}).textContent || "");
  await page.clock.setFixedTime(new Date(o.now));
  // The once-a-minute checks, run by hand below instead of waited for (after the clock, which has its own setInterval).
  await page.addInitScript(() => { const si = window.setInterval; window.__min = []; window.setInterval = (f, ms, ...a) => { if (ms === 60000) window.__min.push(f); return si(f, ms, ...a); }; });
  try {
    await page.goto(SITE, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.tfLeaflet && window.tfSki && window.tfSki.avyToday && window.tfSkiAvySpot, null, { timeout: 60000 });
    await page.move(o.at);
    await page.waitForFunction(() => { const c = document.getElementById("avCard"); return c && !c.hidden && c.querySelector(".av-days, .av-line") && !/Loading|Chargement/.test(c.textContent); }, null, { timeout: 30000 });
    await page.waitForTimeout(500);
    await fn(page);
  } catch (e) { say(false, `${o.name}: ${String(e.message).split("\n")[0]}`); } finally { await ctx.close(); }
}
const NOW = "2026-12-25T17:30:00Z", S2S = [50.1, -123], CHIC = [48.95, -66.2], HAK = [36.7, 137.8], old = janDay("2026-12-25", 1, 3), next = janDay("2026-12-26", 2, 2);
const spot = (at) => `window.tfSkiAvySpot.html(${at[0]}, ${at[1]}, { g: { e: 1900, slope: 35, asp: 0, max: 35 }, cls: { c: 2, label: "Challenging", color: "#000", why: [] } }).avy`;

for (const tz of ["America/Vancouver", "Asia/Tokyo"]) await scene({ name: tz, tz, now: NOW, at: S2S, file: file(old) }, async (p) => {
  const t = await p.evaluate((c) => window.tfSki.avyToday(c[0], c[1]), S2S), key = await p.evaluate(() => (document.querySelector("[data-avy-src]") || {}).textContent || "");
  say(await p.day() === "Friday" && /Considerable/.test(await p.card()), `phone on ${tz}, Friday in B.C.: the card shows Friday (${await p.day()})`);
  say(!!t.bands && t.bands.map((b) => b.r).join() === "3,3,2" && /Today/.test(key), `phone on ${tz}: "Today" is Friday's 3, 3, 2 (${t.bands ? t.bands.map((b) => b.r).join() : t.none}; key "${key}")`);
  if (tz === "Asia/Tokyo") {
    // Opened where nobody forecasts (the phone's own date is taken there), then moved to B.C.
    await p.reload({ waitUntil: "domcontentloaded" });
    await p.waitForFunction(() => window.tfLeaflet && window.tfSki && window.tfSkiAvySpot, null, { timeout: 60000 });
    await p.move([43.6, -79.4]); await p.move(S2S);
    say(await p.day() === "Friday", `opened in Toronto, moved to B.C.: Friday (${await p.day()})`);
    await p.move(HAK); await p.move(S2S); say(await p.day() === "Friday", `back from Japan's map: still Friday in B.C. (${await p.day()})`); }
  if (tz === "America/Vancouver") {
    await p.move([59.65, -136.6]);
    say(/will resume forecasting/.test(await p.card()) && /by Avalanche Canada/.test(await p.card()), "no forecast in Haines Pass: the bulletin's own words and issuer show");
  }
});
// Two riders near each other ticked the same sign (every pull request's website check went red on 2026-12-25): each
// report keeps its own words, and that isn't the same information twice.
const rider = (id, title) => ({ id, lat: CHIC[0], lon: CHIC[1], date: "2026-12-24T12:00:00", title, types: ["skiing"], av: { seen: false, what: "", signs: ["30 cm or more of new snow in past 24 hours"], trigger: "", aspect: "", band: "" }, text: "" });
await scene({ name: "riders", wide: true, now: NOW, at: CHIC, file: file(old), riders: { builtAt: "2026-12-25T16:00:00Z", days: 14, reports: [rider("r1", "North bowl"), rider("r2", "South bowl")] } }, async (p) => {
  await p.evaluate(() => { document.getElementById("avMore").open = true; document.querySelectorAll("#avCard details").forEach((d) => { d.open = true; }); const m = document.querySelector("#avCard .sk-min"); if (m) m.scrollIntoView({ block: "center" }); });
  await p.waitForTimeout(500);
  const n = await p.evaluate(() => [...document.querySelectorAll("#avCard .sk-min li")].filter((x) => /30\s*cm or more/.test(x.innerText)).length), twice = (await p.evaluate(doubleProblems, DOUBLES_ARGS)).filter((x) => /30\s*cm or more/.test(x));
  say(n === 2 && !twice.length, `two riders' reports with the same sign both show, and don't count as a double (${n}${twice.length ? `; ${twice[0]}` : ""})`);
});
{
  // The saved copy without its time zone (older files), then the live bulletin with it.
  const f = file(old); f.areas.forEach((a) => { if (a.forecast) delete a.forecast.tz; });
  await scene({ name: "saved copy with no zone", tz: "Asia/Tokyo", now: NOW, at: S2S, file: f, live: live(["north"]) }, async (p) => {
    await p.waitForFunction(() => document.querySelectorAll("#avCard .av-days button").length === 3, null, { timeout: 10000 }).catch(() => {});
    say(await p.day() === "Friday", `phone on Tokyo time, saved copy with no zone, then the live bulletin: Friday (${await p.day()})`);
  });
}
await scene({ name: "Chic-Chocs", now: NOW, at: CHIC, file: file(old) }, async (p) => {
  const c = await p.card(), s = await p.evaluate(`(() => { const d = document.createElement("div"); d.innerHTML = ${spot(CHIC)}; return d.textContent.replace(/\\s+/g, " "); })()`);
  say(/N NE E · Alpine; N · Treeline/.test(c) && !/N NE E · Alpine, Treeline/.test(c), "a problem's words give each band's own aspects");
  say(/What Avalanche Québec says to do/.test(c) && /What Avalanche Québec says to do/.test(s) && /by Avalanche Québec/.test(s) && !/(What|by) Avalanche Canada|Avalanche Canada's (alpine|treeline|below|problem)/.test(c + s), "Avalanche Québec's bulletin is never called Avalanche Canada's");
  say(/Issued Dec\.? 24.*by Avalanche Québec\./.test(s), "This spot says who issued its ratings and when");
  const w = await p.evaluate((x) => window.tfSki.avyToday(x[0], x[1]), CHIC);
  say(/Dec/.test(w.when || "") && w.owner === "Avalanche Québec", `the Today card gets the issuer and issue time (${w.owner}, ${w.when})`);
});
{
  const o = { name: "Japan left open", tz: "Asia/Tokyo", now: "2026-12-25T22:20:00Z", at: HAK, file: file(old) };
  await scene(o, async (p) => {
    // The Japan Avalanche Network's rule (2026-12-31): a rating is shown until 10 p.m. the day it came out, never after.
    const before = await p.card();
    say(/No danger rating here right now/.test(before) && !/Considerable/.test(before) && /until 10 p\.m\. in Japan/.test(before), `Japan, 7:20 am: yesterday's rating is gone, and the card says why (${before.slice(0, 90)})`);
    await p.move([36.7, 138.03]);   // on a village just outside the area: the morning's rating is still read for it
    o.file = file(next);
    await p.clock.setFixedTime(new Date("2026-12-25T22:45:00Z"));
    await p.evaluate(() => window.__min.forEach((f) => { try { f(); } catch {} }));
    await p.waitForTimeout(1500);
    await p.move(HAK);
    const c = await p.card();
    say(!/No danger rating/.test(c) && /Moderate/.test(c), `left open, the morning's bulletin shows by itself (${c.slice(0, 90)})`);
  });
}
{
  const f = file(old), at = [42.86, 140.7], local = (text) => ({ owner: "Niseko Avalanche Institute", title: "Niseko Avalanche Info", no: "21", issued: "2026-12-24T22:18:00Z", url: "https://niseko.nadare.info/", ring: box(42.78, 140.52, 42.94, 140.8), text });
  const area = { id: "jan-9", name: "SW Hokkaido (Japan)", rings: [box(42.5, 140.3, 43.2, 141.2)], forecast: janDay("2026-12-25", 9, 2), local: local("Niseko Avalanche Information No.21\n\nMoiwa base 6am: 20cm snowfall.\n\nGates 6 and 7 may open.") };
  f.areas.push(area);
  await scene({ name: "Niseko's own report", tz: "Asia/Tokyo", now: "2026-12-25T02:00:00Z", at, file: f }, async (p) => {
    const c = await p.card(), s = await p.evaluate(`(() => { const d = document.createElement("div"); d.innerHTML = ${spot(at)}; return d.textContent.replace(/\\s+/g, " "); })()`);
    for (const [n, t] of [["the card", c], ["This spot", s]]) { const k = (t.match(/Niseko Avalanche Info(rmation)?\s*No/g) || []).length; if (n === "the card" || k) say(k === 1 && /Moiwa base 6am: 20cm snowfall\./.test(t) && /Gates 6 and 7 may open\./.test(t), `Niseko's own report on ${n}: its title once, its words as written (${k})`); }
  });
}
// Left open past 10 p.m. in Japan: the rating goes by itself, with no signal too. And only the ratings show (alex 2026-12-31).
await scene({ name: "Japan, 10 p.m.", tz: "Asia/Tokyo", now: "2026-12-25T12:55:00Z", at: HAK, file: file(old) }, async (p) => {
  const c = await p.card(), s = await p.evaluate(spot(HAK)), key = await p.evaluate(() => (document.getElementById("skBars") || {}).textContent || "");
  say(/Considerable/.test(c) && /only one part of the Japan Avalanche Network's bulletin/.test(c), `9:55 p.m. in Japan: the rating shows, and what it is (${c.slice(0, 60)})`);
  say(/avalanche_informations|nadare\.jp/.test(s) && !/lists no avalanche problems|Stripes/.test(s + c + key), "no word on the bulletin's problems, no stripes in the key: its link has them");
  say(/7(:00)?\s?a\.?m\.? \(Japan time\)/.test(c), "a bulletin's time is Japan's, and says so (alex 2026-12-30: Vancouver's time, with no zone)");
  const v1 = await p.evaluate(() => window.tfGround && window.tfGround.avy ? window.tfGround.avy.ver() : null);
  await p.clock.setFixedTime(new Date("2026-12-25T13:00:01Z"));
  // Moving the map draws the cards again, before any minute's check: the rating is off then too (second look 2026-12-31).
  await p.move([36.71, 137.8]);
  await p.waitForTimeout(800);
  const d = await p.card(), t = await p.evaluate((x) => window.tfSki.avyToday(x[0], x[1]), HAK);
  await p.evaluate(() => window.__min.forEach((f) => { try { f(); } catch {} }));
  await p.waitForTimeout(500);
  const v2 = await p.evaluate(() => window.tfGround && window.tfGround.avy ? window.tfGround.avy.ver() : null);
  say(v1 != null && v2 !== v1, `the slopes' colours are drawn again without it (${v1} to ${v2})`);
  say(!/Considerable/.test(d) && /No danger rating here right now/.test(d) && t.none === "forecast", `10:01 p.m.: no rating, the day is over (${d.slice(0, 60)}; ${t.none})`);
  await p.move([36.7, 138.03]);
  const n = await p.card();
  say(/The nearest is Hakuba, \d+ km away/.test(n) && /area_id=1/.test(await p.evaluate(() => document.getElementById("avCard").innerHTML)), `just outside: the nearest area, how far, its own bulletins (${n.slice(0, 110)})`);
});
{
  const o = { name: "same bulletin, other order", now: NOW, at: S2S, file: file(old), live: live(["north", "east", "southwest"]) };
  await scene(o, async (p) => {
    // The live bulletin's first drawing comes before the mark: only it names a problem, the saved copy has none. (On a slow
    // runner it came after, and its own drawing wiped the mark: PR 1507's website check, 2026-12-26.)
    await p.waitForFunction(() => /Wind Slab/.test(document.getElementById("avCard").textContent), null, { timeout: 20000 });
    await p.evaluate(() => { document.querySelector("#avCard .av-bands").dataset.mine = "1"; });
    o.live = live(["southwest", "north", "east"]);
    await p.clock.setFixedTime(new Date("2026-12-25T18:10:00Z"));
    await p.evaluate(() => window.__min.forEach((f) => { try { f(); } catch {} }));
    await p.waitForTimeout(1500);
    say(await p.evaluate(() => !!document.querySelector('#avCard .av-bands[data-mine]')), "the same bulletin with its aspects in another order draws nothing again");
    say(/N E SW · Alpine/.test(await p.card()), "aspects read in compass order");
  });
}
{
  const flagged = live(["north"]); flagged[0].notifications = [{ type: "spaw", content: "<a href=\"https://avalanche.ca/spaw\">SPAW In Effect</a>" }];
  await scene({ name: "SPAW", now: NOW, at: S2S, file: file(old), live: flagged }, async (p) => {
    await p.waitForFunction(() => /Wind Slab/.test(document.getElementById("avCard").textContent), null, { timeout: 20000 });
    const c = await p.card(), s = await p.evaluate(spot(S2S)), link = await p.evaluate(() => !!document.querySelector('#avCard a[href="https://avalanche.ca/spaw"]'));
    say(/Special Public Avalanche Warning in effect here/.test(c) && link && /Special Public Avalanche Warning in effect here/.test(s) && !/\(Avalanche Canada\)/.test(c), "a Special Public Avalanche Warning on the bulletin shows on the card (with its page) and This spot");
  });
  // Past its valid time (Friday 23:00Z) the bulletin no longer says a warning is in effect, on This spot either.
  await scene({ name: "SPAW expired", now: "2026-12-26T01:00:00Z", at: S2S, file: (() => { const f = file(old); f.areas[0].forecast.spaw = true; return f; })() }, async (p) => {
    say(!/Special Public Avalanche Warning/.test((await p.card()) + (await p.evaluate(spot(S2S)))), "an expired bulletin's warning isn't shown as in effect");
  });
  await scene({ name: "SPAW saved copy, French", fr: true, now: NOW, at: S2S, file: (() => { const f = file(old); f.areas[0].forecast.spaw = true; return f; })() }, async (p) => {
    const c = await p.card(), fr = await p.evaluate(() => !!document.querySelector('#avCard a[href="https://avalanche.ca/fr/spaw"]'));
    say(/Avertissement spécial d’avalanche pour le public en vigueur ici/.test(c) && fr, "the saved copy's warning shows, in Avalanche Canada's French with its French page");
  });
  // A still-valid bulletin with no days to show takes the card's short path: the warning showed on This spot but not on
  // the card (code review 2027-01-01, after PR 1596).
  await scene({ name: "SPAW, no days", now: NOW, at: S2S, file: (() => { const f = file(old); f.areas[0].forecast.spaw = true; f.areas[0].forecast.days = []; f.areas[0].forecast.highlights = "Regular forecasts are paused. Field observations are limited."; return f; })() }, async (p) => {
    const c = await p.card();
    // This spot said our own season sentence there, not the bulletin's words (avalanche audit 2027-01-01, B1).
    const s1 = (await p.evaluate(spot(S2S))).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    say(/No danger ratings here right now/.test(s1) && /Regular forecasts are paused\. Field observations are limited\./.test(s1) && /Issued/.test(s1) && !/daily forecasts run from/.test(s1), `This spot gives a bulletin with no days left in its own words, with its issue time (${s1.slice(0, 200)})`);
    const issued = await p.evaluate(() => !!document.querySelector("#avCard .av-issued"));
    say(/No forecast for this area right now/.test(c) && /Special Public Avalanche Warning in effect here/.test(c) && issued, `a warning on a bulletin with no days left shows on the card, with its issue time (${c.slice(0, 90)})`);
  });
  // At computer size the card and This spot sit side by side: the warning showed on both at once (Fable second look
  // 2027-01-01, after PR 1596). This spot's part is filled as fillSpotAvy does (the test has no terrain tiles).
  // A spot in another area keeps its own warning (code review 2027-01-01: the card is for the map's centre).
  await scene({ name: "SPAW once, computer", wide: true, now: NOW, at: S2S, file: (() => { const f = file(old); f.areas.forEach((a) => { a.forecast.spaw = true; }); return f; })() }, async (p) => {
    await p.card();
    const shown = (js) => p.evaluate(async (js) => {
      const s = document.getElementById("skSpot"), a = document.getElementById("skSpotAvy"); if (!s) return -1;
      s.hidden = false; const b = a || s.appendChild(Object.assign(document.createElement("div"), { id: "skSpotAvy" })); b.innerHTML = (0, eval)(js);
      window.tfSki && window.tfSki.avyRender ? window.tfSki.avyRender() : window.dispatchEvent(new Event("tf:jp-alerts"));
      await new Promise((r) => setTimeout(r, 300));
      return [...document.querySelectorAll(".av-spaw")].filter((e) => e.getClientRects().length).length;
    }, js);
    const n = await shown(spot(S2S)), m = await shown(spot(CHIC));
    say(n === 1 && m === 2, `the warning shows once with the avalanche card and This spot both open at computer size, and a spot in another area keeps its own (${n}, ${m} shown)`);
    // Narrowed to phone size the card hides and This spot shows the warning alone (code review 2027-01-01).
    await shown(spot(S2S)); await p.setViewportSize({ width: 430, height: 932 }); await p.waitForTimeout(300);
    const k = await p.evaluate(() => [...document.querySelectorAll("#skSpotAvy .av-spaw")].filter((e) => e.getClientRects().length).length);
    say(k === 1, `narrowed to phone size, This spot shows the warning again (${k} shown)`);
  });
  await scene({ name: "no SPAW", now: NOW, at: S2S, file: file(old), live: live(["north"]) }, async (p) => {
    await p.waitForFunction(() => /Wind Slab/.test(document.getElementById("avCard").textContent), null, { timeout: 20000 });
    say(!/Special Public Avalanche Warning/.test(await p.card()) && !/Special Public Avalanche Warning/.test(await p.evaluate(spot(S2S))), "no warning on a bulletin without one (card and This spot)");
  });
}
{
  // 12 and 14. The hike's line is built as hike.js does, from the same reading of today's ratings (tfSki.avyToday).
  const flagged = live(["north"]); flagged[0].notifications = [{ type: "spaw", content: "SPAW In Effect" }];
  flagged[0].report.problems[0].data.expectedSize = { min: "1.0", max: "2.5" };
  const hikeLine = (at) => `(async () => { await window.tfLoadSport("hike"); const t = await window.tfSki.avyToday(${at[0]}, ${at[1]}); const d = document.body.appendChild(document.createElement("div")); d.innerHTML = window.tfHike.avyLineOf(t, { hi: 1900 }); await new Promise((r) => setTimeout(r, 400)); const o = { t: d.textContent.replace(/\\s+/g, " "), link: (d.querySelector(".hk-spaw a") || {}).href || "", spaw: t.spaw }; d.remove(); return o; })()`;
  for (const fr of [false, true]) await scene({ name: `Hiking's line, SPAW${fr ? ", French" : ""}`, fr, now: NOW, at: S2S, file: file(old), live: flagged }, async (p) => {
    await p.waitForFunction(() => /Wind Slab|Plaque à vent/.test(document.getElementById("avCard").textContent), null, { timeout: 20000 });
    const h = await p.evaluate(hikeLine(S2S)), c = await p.card();
    say(h.spaw === true && (fr ? /Avertissement spécial d’avalanche pour le public en vigueur ici/ : /Special Public Avalanche Warning in effect here/).test(h.t) && h.link === (fr ? "https://avalanche.ca/fr/spaw" : "https://avalanche.ca/spaw") && /Considerable|Considérable/.test(h.t),
      `Hiking's avalanche line says the bulletin's Special Public Avalanche Warning, with its page${fr ? ", in French" : ""} (${h.t.slice(0, 90)})`);
    say(fr ? /Taille 1-2,5/.test(c) && !/1[.,]0/.test(c) : /Size 1-2\.5/.test(c) && !/1\.0/.test(c), `a problem's size reads as plain numbers${fr ? " in French" : ""} (${(c.match(/(Size|Taille) [\d.,-]+/) || [""])[0]})`);
  });
  // 15. The slopes a problem names stand out more from the card than the others, in light and in dark mode.
  for (const theme of ["light", "dark"]) await scene({ name: `wheel, ${theme}`, now: NOW, at: S2S, file: file(old), live: live(["north", "east"]) }, async (p) => {
    await p.waitForFunction(() => /Wind Slab/.test(document.getElementById("avCard").textContent), null, { timeout: 20000 });
    const r = await p.evaluate(async (theme) => {
      document.documentElement.dataset.theme = theme; document.getElementById("avMore").open = true; await new Promise((ok) => setTimeout(ok, 300));
      const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255; };
      const svg = document.querySelector("#avCard .av-prob svg"); let e = svg, bg = "rgba(0, 0, 0, 0)";
      while (e && /rgba\(0, 0, 0, 0\)|transparent/.test(bg)) { bg = getComputedStyle(e).backgroundColor; e = e.parentElement; }
      const f = (on) => lum(getComputedStyle(svg.querySelector(`path[data-on="${on}"]`)).fill), b = lum(bg);
      return { on: Math.abs(f(1) - b), off: Math.abs(f(0) - b), n: svg.querySelectorAll('path[data-on="1"]').length };
    }, theme);
    say(r.n === 2 && r.on > 0.4 && r.on > r.off * 2, `${theme} mode: the 2 slopes a problem names stand out from the card, the others don't (${r.on.toFixed(2)} against ${r.off.toFixed(2)})`);
  });
  await scene({ name: "Hiking's line, no SPAW", now: NOW, at: S2S, file: file(old), live: live(["north"]) }, async (p) => {
    await p.waitForFunction(() => /Wind Slab/.test(document.getElementById("avCard").textContent), null, { timeout: 20000 });
    const h = await p.evaluate(hikeLine(S2S));
    say(!h.spaw && !/Special Public Avalanche Warning/.test(h.t) && /Considerable/.test(h.t), "no warning on Hiking's line for a bulletin without one");
  });
  // 13. A bulletin good until Sunday, read at 10:30 Friday in B.C. on a phone on Tokyo time (Saturday there): today's
  // ratings end at midnight in B.C., not at the phone's, nor only when the bulletin runs out.
  const long = file(old); long.areas[0].forecast.validUntil = "2026-12-27T23:00:00Z";
  const eve = file(old); eve.areas[0].forecast.validUntil = "2026-12-27T23:00:00Z"; eve.areas[0].forecast.days = eve.areas[0].forecast.days.slice(1);
  const bcDay = (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: "America/Vancouver" });
  for (const [name, f, want] of [["today's ratings", long, (t) => !!t.bands], ["a forecast already on the next day", eve, (t) => t.none === "later"]]) await scene({ name: `area's midnight, ${name}`, tz: "Asia/Tokyo", now: NOW, at: S2S, file: f }, async (p) => {
    const t = await p.evaluate((c) => window.tfSki.avyToday(c[0], c[1]), S2S), u = t.until || 0;
    say(want(t) && u > 0 && bcDay(u - 60000) === "2026-12-25" && bcDay(u + 60000) === "2026-12-26", `${name} on a phone on Tokyo time: good until midnight in B.C. (${u ? new Date(u).toISOString() : "no end"}${t.none ? `, ${t.none}` : ""})`);
  });
  // (the checks run on the trimmed site: no spaces to count on)
  const today = (await readFile(join(root, "today.js"), "utf8")).replace(/\s+/g, ""), fw = (await readFile(join(root, "first-win.js"), "utf8")).replace(/\s+/g, "");
  say(/if\(a\.none\)return\{[^}]*until:a\.until\|\|null/.test(fw), "the first answer card's \"next day\" note ends at the area's midnight too");
  say(/until:Math\.min\(Infinity,\.\.\.avys\.filter\(\(a\)=>a&&a\.until\)/.test(today), "the Today card reads again at the first answer's end, a rating's or a \"next day\" note's");
}
// 16. A bulletin's own notice (notifications type "info": Parks Canada's and Kananaskis's closures for avalanche control)
// was shown nowhere (avalanche audit 2027-01-01, B4). Its own words and link on the avalanche card, the issuer's French
// in French, never a notice still being translated, never from a bulletin past its valid time.
{
  const EN = "Large areas of the park are CLOSED for highway avalanche control using EXPLOSIVES. Real-time area status is only posted here.", FR = "De vastes secteurs du parc sont FERMÉS pour le déclenchement préventif d'avalanches. L'état des secteurs est affiché ici.";
  const note = (t) => ({ type: "info", content: `<p>${t.replace(/(here|ici)\.$/, '<a href="https://www.pc.gc.ca/apps/Rogers-Pass">$1</a>.')}</p>` }), wait = { type: "info", content: "<p>Traduction en cours</p>" };
  const en = live(["north"]); en[0].notifications = [note(EN)];
  const fr = live(["north"]); fr[0].notifications = [wait, note(FR)];
  const frWait = live(["north"]); frWait[0].notifications = [wait];
  const seen = () => [...document.querySelectorAll("#avCard .av-info")].map((e) => ({ t: e.querySelector("span").textContent, u: (e.querySelector("a") || {}).href || "", l: (e.querySelector("a") || {}).textContent || "" }));
  const ready = (p) => p.waitForFunction(() => /Wind Slab|Plaque à vent/.test(document.getElementById("avCard").textContent), null, { timeout: 20000 });
  await scene({ name: "Notice", now: NOW, at: S2S, file: file(old), live: en }, async (p) => {
    await ready(p);
    const n = await p.evaluate(seen), s = await p.evaluate(spot(S2S));
    say(n.length === 1 && n[0].t === EN && n[0].u === "https://www.pc.gc.ca/apps/Rogers-Pass" && n[0].l === "Read more on pc.gc.ca", `the bulletin's closure notice is on the avalanche card in its own words, with its link (${JSON.stringify(n).slice(0, 160)})`);
    say(!/EXPLOSIVES/.test(s), "and not a second time on This spot");
    // The native 3D card: the notice's words in its notes, not as a warning about the forecast, without the link words.
    const nat = await p.evaluate(() => { const c = document.getElementById("avCard"), txt = (e) => (e ? e.textContent.replace(/\s+/g, " ").trim() : ""); return [...c.querySelectorAll(".av-warn")].map((w) => txt(/av-spaw|av-info/.test(w.className) ? w.querySelector("span") || w : w)); });
    say(nat.includes(EN) && /\/av-spaw\|av-info\/\.test\(w\.className\)/.test(await readFile(join(root, "native-avalanche.js"), "utf8")), `the native card gets the notice on its closed card, in its own words only (${nat.join(" / ").slice(0, 120)})`);
    await p.clock.setFixedTime(new Date("2026-12-26T01:00:00Z"));
    await p.evaluate(() => window.__min.forEach((f) => { try { f(); } catch {} }));
    await p.waitForTimeout(1500);
    say(!(await p.evaluate(seen)).length, "a bulletin past its valid time no longer shows its notice");
  });
  await scene({ name: "Notice, French", fr: true, now: NOW, at: S2S, file: file(old), live: en, liveFr: fr }, async (p) => {
    await ready(p); await p.waitForTimeout(1500);
    const n = await p.evaluate(seen);
    say(n.length === 1 && n[0].t === FR && n[0].l === "En savoir plus sur pc.gc.ca", `in French, the issuer's own French notice only (${JSON.stringify(n).slice(0, 200)})`);
  });
  await scene({ name: "Notice, French on its way", fr: true, now: NOW, at: S2S, file: file(old), live: en, liveFr: frWait }, async (p) => {
    await ready(p); await p.waitForTimeout(1500);
    const n = await p.evaluate(seen);
    say(n.length === 1 && n[0].t === EN, `a notice still being translated stays in the issuer's English words (${JSON.stringify(n).slice(0, 120)})`);
  });
  // Two notices, one still being translated: both stay, in the issuer's English (a closure notice is never dropped).
  const en2 = live(["north"]); en2[0].notifications = [note(EN), { type: "info", content: "<p>All areas require Winter Permits.</p>" }];
  await scene({ name: "Notice, half in French", fr: true, now: NOW, at: S2S, file: file(old), live: en2, liveFr: fr }, async (p) => {
    await ready(p); await p.waitForTimeout(1500);
    const n = await p.evaluate(seen);
    say(n.length === 2 && n[0].t === EN && /Winter Permits/.test(n[1].t), `a French copy with fewer notices never drops one (${n.length})`);
  });
  // As many in French, but another notice (its own still being translated): the English one stays.
  const frOther = live(["north"]); frOther[0].notifications = [wait, { type: "info", content: '<p>Fermetures saisonnières pour le caribou. <a href="https://parcs.canada.ca/caribou">Détails</a></p>' }];
  await scene({ name: "Notice, another in French", fr: true, now: NOW, at: S2S, file: file(old), live: en, liveFr: frOther }, async (p) => {
    await ready(p); await p.waitForTimeout(1500);
    const n = await p.evaluate(seen);
    say(n.length === 1 && n[0].t === EN, `a French notice about something else never takes a closure notice's place (${JSON.stringify(n).slice(0, 120)})`);
  });
  await scene({ name: "No notice", now: NOW, at: S2S, file: file(old), live: live(["north"]) }, async (p) => {
    await ready(p);
    say(!(await p.evaluate(seen)).length, "a bulletin with no notice shows none");
  });
}
await scene({ name: "French", fr: true, now: NOW, at: CHIC, file: file(old) }, async (p) => {
  const c = await p.card();
  say(/Plaque persistante et profonde/.test(c) && /N NE E · Alpin; N · Limite forestière/.test(c), `French problem name and bands as Avalanche Canada writes them (${(c.match(/Plaque[^P]{0,70}/) || [c.slice(0, 80)])[0]})`);
  say(/Ce qu'Avalanche Québec conseille de faire/.test(c) && /par Avalanche Québec/.test(c), "French names the issuer");
});
// The bell (notify.js) and the push job (push-loam.mjs) keep an alert's last level only while Japan's next bulletin is on
// its way, so the same level doesn't ring "up" each morning; a paused area's old bulletin (Haines Pass, valid until
// March, its days past) never holds one, or the first real rise when forecasts resume would not ring.
{
  const read = (f) => readFile(join(root, f), "utf8"), between = (src, x, y) => { const at = src.slice(src.search(x)); return at.slice(0, at.search(y)); };
  const night = Date.parse("2026-12-25T17:30:00Z"), jan = janDay("2026-12-25", 1, 3), haines = file(jan).areas.find((x) => x.name === "Haines Pass").forecast;   // 2:30 am on the 26th in Japan
  const env = `const Date = class extends globalThis.Date { constructor(...a) { super(...(a.length ? a : [${night}])); } static now() { return ${night}; } };`;
  const TT = `const TT = { today: (f) => new Date().toLocaleDateString("en-CA", { timeZone: f.tz || "Asia/Tokyo" }) };`;
  const over = { id: "jan-1", forecast: null, ended: "2026-12-23T13:00:00Z" }, paused = { id: "a-haines", forecast: haines };   // Japan's area, 52 hours after its ratings ended
  const run = (code, end) => { try { return new Function("over", "paused", env + TT + code + end)(over, paused); } catch (e) { return [String(e.message)]; } };
  const bell = run(between(await read("notify.js"), /const\s+dayOf\s*=/, /const\s+mark\s*=/), ";return [waiting(over), waiting(paused)];");
  say(bell.join() === "true,false", `the bell keeps a level overnight in Japan only (${bell.join()})`);
  const push = run(`const avyData = null;${between(await read("scripts/push-loam.mjs"), /const avyToday =/, /const avyAreas =/)}`, ";return [over, paused].map((a) => avyJustEnded(a) && !avyLive(a.forecast));");
  say(push.join() === "true,false", `the push job does the same (${push.join()})`);
  // The tour list's light goes by the area's day too (it named no day for tomorrow's light on a phone ahead of B.C.).
  const pill = ((await read("winter.js")).match(/lightPill\(k\.l[^\n]{0,90}/) || [""])[0];
  say(/area\.forecast\)/.test(pill), "the tour list's light gets its forecast, for its day");
}
await browser.close(); server.close();
if (bad.length) { console.log(`${bad.length} avalanche audit check(s) failed`); process.exit(1); }
console.log("Avalanche audit checks passed");
