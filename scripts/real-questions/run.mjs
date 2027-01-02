// Real questions (alex 2027-01-02): asks the live app what a real person would ask, in every sport, in English and French,
// from several places, and keeps each answer, the first result's card, its time and its picture for the judge.
//   node scripts/real-questions/run.mjs <out.jsonl> [only, a regex on place-sport-language] [pages at once, 3]
// Words are read on the phone ("No thanks" to Google's AI), so it never uses the app's AI questions of the day, and
// usage.js stays off in an automated browser. Live data is asked as one person would: one page for each place and sport.
import { createRequire } from "node:module";
import { appendFileSync, mkdirSync } from "node:fs";
const { chromium } = createRequire(process.cwd() + "/")("playwright");
const [OUT, ONLY = ".", PAR = "3"] = process.argv.slice(2); const SHOTS = OUT.replace(/\.jsonl$/, "-shots"); mkdirSync(SHOTS, { recursive: true });
const P = { whistler:["Whistler",50.1163,-122.9574,"America/Vancouver"], squamish:["Squamish",49.7016,-123.1558,"America/Vancouver"], kamloops:["Kamloops",50.6745,-120.3273,"America/Vancouver"], canmore:["Canmore",51.0892,-115.3593,"America/Edmonton"], quebec:["Québec",46.8139,-71.208,"America/Toronto"], halifax:["Halifax",44.6488,-63.5752,"America/Halifax"], niseko:["Niseko",42.8619,140.7044,"Asia/Tokyo"] };
const EN = {
 mtb:["I want to go ride tomorrow","2 hour loop near me today","4 hour loop near me today","easy ride for my kids this weekend","best trails near {P} right now","where should I ride today","blue trails near {P} this weekend","trails with no snow near me"],
 hike:["hike about 2-3 hours in {P}","2 to 3 hour hike near {P}","easy hike with kids tomorrow near {P}","hike to a waterfall near {P}","hike to a viewpoint this weekend near {P}","short walk near me today","snowshoe near {P} tomorrow","summit hike near {P} today"],
 moto:["ride by the river from where I am now","3 hour dirt loop from here tomorrow","where can I ride today with no snow","easy gravel ride near {P} this weekend","ADV routes near {P}","loop from {P} 4 hours","gas and camping near me"],
 ski:["ski tour near {P} today","simple ski tour near {P} tomorrow","avalanche danger near {P} tomorrow","cross country skiing near me today","huts near {P}","snowshoe near {P} this weekend","where is the best snow this weekend","backcountry skiing for beginners near me"],
 fish:["where can I fish near me","where can I fish today near {P}","trout lakes near {P}","can I ice fish near {P} this weekend","what is open to fish today","river fishing near me tomorrow","fishing with kids near {P}"],
 hunt:["what can I hunt this weekend near {P}","where can I hunt near me today","deer season near {P}","grouse near {P} tomorrow","is anything open today","where can I hunt birds near me"] };
const FR = {
 mtb:["je veux aller rouler demain","boucle de 2 heures près de moi aujourd'hui","sentiers faciles près de {P} en fin de semaine"], hike:["randonnée de 2 à 3 heures près de {P}","randonnée facile avec enfants demain","raquette près de {P} en fin de semaine"],
 moto:["balade de 3 heures sur la terre près de moi","route de gravier près de {P} demain","où rouler aujourd'hui sans neige"], ski:["ski de randonnée près de {P} demain","danger d'avalanche près de {P}","ski de fond près de moi"],
 fish:["où pêcher près de moi aujourd'hui","lacs à truite près de {P}","pêche sur la glace près de {P}"], hunt:["qu'est-ce que je peux chasser en fin de semaine","chasse au chevreuil près de {P}","où chasser près de moi"] };
const MORE = { "whistler-fish":["fishing in Green Lake tomorrow","fishing in Green River today","can I fish Alta Lake this weekend"], "whistler-hike":["Joffre Lakes tomorrow","Garibaldi Lake hike this weekend","1 hour walk with a stroller"], "whistler-moto":["by the Fraser river from where I am now","Hurley road tomorrow","ride to Lillooet this weekend"], "whistler-ski":["Musical Bumps ski tour tomorrow","4 hour ski tour from Whistler"], "whistler-mtb":["ride in Squamish tomorrow","ride in Pemberton this weekend"],
 "kamloops-moto":["by the Fraser river from where I am now"], "kamloops-hunt":["mule deer this weekend","can I hunt in Lac du Bois"], "canmore-hike":["Ha Ling Peak tomorrow","hike in Banff this weekend"], "canmore-ski":["Bow Hut ski tour tomorrow","avalanche danger in Kananaskis today"], "canmore-hunt":["can I hunt in Banff"], "canmore-fish":["can I fish the Bow River today"], "quebec-hike":["hike in Jacques-Cartier park tomorrow"], "halifax-fish":["salmon fishing near Halifax today"], "squamish-fish":["can I fish the Squamish River today"], "niseko-ski":["backcountry gates at Niseko today","ski tour on Mount Yotei tomorrow","ski tour near Rusutsu this weekend"] };
const jobs = [];
for (const pl of Object.keys(P)) for (const s of Object.keys(EN)) { if (pl === "niseko" && s !== "ski") continue; jobs.push({ pl, s, lang:"en", qs: [...EN[s], ...(MORE[`${pl}-${s}`] || [])] }); if (pl === "quebec" || pl === "whistler" || pl === "niseko") jobs.push({ pl, s, lang:"fr", qs: FR[s] }); }
const todo = jobs.filter(j => new RegExp(ONLY).test(`${j.pl}-${j.s}-${j.lang}`));
const b = await chromium.launch(process.env.TF_CHROME ? { channel: process.env.TF_CHROME } : {});
const text = (p) => p.evaluate(() => { const d = [...document.querySelectorAll("dialog[open]")].filter(x => x.querySelector(".ask-out")).pop(); if (d) return [d.querySelector(".ask-head").innerText, d.querySelector(".ask-out").innerText];
  const r = ["#mtFind", "#mtDay"].map((q) => document.querySelector(q)).find((e) => e && !e.hidden && e.innerText.trim()); return r ? ["Rides card", r.innerText] : null; });   // ADV rides answer on the map's card
const press = (p, re) => p.evaluate((re) => { const r = new RegExp(re), x = [...document.querySelectorAll("dialog[open] button, dialog[open] a, .rk-btns button")].find(b => r.test(b.textContent.trim())); if (x) x.click(); return !!x; }, re).catch(() => false);
// The card the first result opened: the sport's own cards, or the MTB trail sheet.
const cardText = () => { const vis = (e) => e && !e.hidden && e.offsetParent !== null && e.innerText.trim().length > 20;
  const all = ["#hkHike","#hkPlace","#fsSpot","#hnSpot","#mtFind","#mtDay","#mtRoute","#mtSpot","#mtNear","#skDetail","#skSpot","#skStation","#skPlan","#detail"].map((s) => document.querySelector(s)).filter(vis);
  const d = [...document.querySelectorAll("dialog[open]")].pop();
  return [...all, d].filter(Boolean).map((c) => (c.id ? "#" + c.id : "window") + "\n" + c.innerText.slice(0, 4000)).join("\n\n") || "page\n" + document.body.innerText.replace(/^[\s\S]*?contributors/, "").slice(0, 3000); };
async function one(j) {
  const [name, lat, lon, tz] = P[j.pl], id = `${j.pl}-${j.s}-${j.lang}`;
  const ctx = await b.newContext({ viewport:{width:430,height:932}, hasTouch:true, isMobile:true, geolocation:{latitude:lat,longitude:lon}, permissions:["geolocation"], locale: j.lang === "fr" ? "fr-CA" : "en-CA", timezoneId:tz, serviceWorkers:"block" });
  await ctx.addInitScript((o) => { try { localStorage.setItem("tf:sport", JSON.stringify(o.s)); localStorage.setItem("tf:lang", o.lang); localStorage.setItem("tf:map3dBy", '{"ski":false}'); localStorage.setItem("tf:view", JSON.stringify({ lat:o.lat, lng:o.lon, zoom:12 })); } catch {} }, { s:j.s, lang:j.lang, lat, lon });
  const p = await ctx.newPage(); let bad = {}, errs = [];
  p.on("pageerror", e => errs.push(String(e).slice(0, 160)));
  p.on("response", r => { if (r.status() >= 400) { const k = new URL(r.url()).host + " " + r.status(); bad[k] = (bad[k] || 0) + 1; } });
  p.on("requestfailed", r => { const f = (r.failure() || {}).errorText || ""; if (/ABORTED/.test(f)) return; const k = new URL(r.url()).host + " " + f; bad[k] = (bad[k] || 0) + 1; });
  try {
    await p.goto("https://trailfinderapp.ca/", { waitUntil:"domcontentloaded", timeout:60000 });
    await p.waitForFunction((s) => document.body.classList.contains("sport-" + s) && window.tfAsk, j.s, { timeout:45000 });
    for (let i = 0; i < 12; i++) { if (await press(p, "^(I agree|J.accepte|J’accepte)")) break; await p.waitForTimeout(400); }
    await p.waitForTimeout(3000);
    for (const [i, q0] of j.qs.entries()) {
      const q = q0.replace("{P}", name); bad = {}; errs = [];
      const t0 = Date.now(); await p.evaluate((q) => { document.querySelectorAll("dialog[open]").forEach(d => { try { d.close(); } catch {} }); ["#mtFind", "#mtDay"].forEach((s) => { const e = document.querySelector(s); if (e) e.hidden = true; }); window.tfAsk.open(q); }, q);
      let last = "", at = 0, x = null;
      for (let k = 0; k < 75; k++) { await p.waitForTimeout(400); await press(p, "^(No thanks|Non merci|I understand and accept|Je comprends et j.accepte)"); x = await text(p); const s = JSON.stringify(x); if (s !== last) { last = s; at = Date.now() - t0; } const waiting = /ask-wait/.test(await p.evaluate(() => [...document.querySelectorAll("dialog[open] .ask-wait")].map(e => e.className).join())); if (!waiting && x && Date.now() - t0 - at > (x[0] === "Rides card" ? 9000 : 3200)) break; }
      const shot = `${SHOTS}/${id}-${i}.png`; await p.screenshot({ path: shot }).catch(() => {});
      const links = await p.evaluate(() => [...document.querySelectorAll("dialog[open] .ask-out button")].map(b => b.textContent.trim().slice(0, 80)).slice(0, 14));
      // the first result's card
      let card = null; const tapped = await p.evaluate(() => { const b = document.querySelector("dialog[open] .ask-out ol button, dialog[open] .ask-out .ask-act, dialog[open] .ask-out li button"); if (!b) return null; b.click(); return b.textContent.trim().slice(0, 100); });
      if (tapped) {
        for (let k = 0, was = null, same = 0; k < 24 && same < 4; k++) { await p.waitForTimeout(600); await press(p, "^(I understand and accept|Je comprends et j.accepte)"); card = await p.evaluate(cardText); same = card && card === was ? same + 1 : 0; was = card; }
        await p.screenshot({ path: shot.replace(".png", "-card.png") }).catch(() => {});
        await p.evaluate(() => [...document.querySelectorAll("[data-back-close], #detail .back")].filter((b) => b.offsetParent !== null && !b.closest("dialog")).forEach((b) => b.click())).catch(() => {});
      }
      appendFileSync(OUT, JSON.stringify({ id, i, place:name, sport:j.s, lang:j.lang, at:new Date().toISOString(), q, ms:at, head:x && x[0], answer:x && x[1], links, tapped, card, bad, errs }) + "\n");
    }
  } catch (e) { appendFileSync(OUT, JSON.stringify({ id, fail:String(e).slice(0, 300), bad, errs }) + "\n"); }
  await ctx.close();
}
const q = [...todo]; await Promise.all(Array.from({ length:+PAR }, async () => { while (q.length) await one(q.shift()); })); await b.close();
