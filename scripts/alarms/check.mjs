// Alarms and emergency features (alex 2027-01-01 "Start many big test"): trip plans, the I'm back reminder, the late
// alert, Adventure moto's check-in alarm and live location, in every sport, English and French, in two time zones.
// Called by scripts/phone-test.mjs with its own helpers: alarmsCheck({ phone, step, SITE, wait, SPORTS, PHONE }).
// What the test found, each step below failing before its fix:
//  - A plan said "call 911 at 8:00 p.m." with no time zone (a friend in Ontario would call three hours early), and the
//    phone's reminder moved by three hours when the phone changed time zone.
//  - The card said "Their calendar alert: 8:00 p.m." when only the message had been sent, and after the dates moved,
//    sending the message alone stopped the "send again" though the alert in the contact's calendar kept the old time.
//  - I'm back: the share sheet closed without sending left no way to tell the contact; tapped while the reminder was
//    still being set, the reminder stayed set; a trip marked back on another device kept its reminder here unless that
//    trip's sport was open.
//  - Check-in alarm: with no location no text opened at all; another sport opened mid-ride turned it off; its emergency
//    number was the map's place, not the rider's.
//  - Live location: a share could stop before its Back by time, so nobody ever saw "Overdue".
// (The French wordings: scripts/i18n/samples-alarms-test.txt.)

const KITS = [["ski", "ski", "skiTrips"], ["hike", "hike", "hikeTrips"], ["fish", "fish", "fishingTrips"], ["hunt", "hunt", "huntTrips"], ["moto", "moto", "motoTrips"], ["mtb", "bike", "bikeTrips"]];

// The phone app, as the page sees it: its notifications and its share sheet, kept in window.__al.
function appPhone({ seed, lang, at }) {
  // The day of the test: only the date is moved, the page's timers and drawing are the browser's own. With
  // Playwright's clock, which replaces those too, Skiing's reminder wasn't set 30 s after the start on GitHub's WebKit
  // (PR 1613; not seen in Chromium). If it comes back, the step's error says what the start-up pass did (boot, off).
  const D = window.Date, t0 = (() => { try { const S = sessionStorage, k = "tf:alT0"; if (!S.getItem(k)) S.setItem(k, D.now()); return +S.getItem(k); } catch { return D.now(); } })(), off = at - t0;
  window.Date = class Date extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + off); } static now() { return D.now() + off; } };
  const A = (window.__al = { pend: {}, shares: [], abort: false, slow: 0, off: [], boot: 0 });
  setTimeout(() => { A.boot = 1; }, 2600);   // just after the page's own start-up pass (2.5 s)
  const LN = {
    checkPermissions: async () => { if (A.slow) await new Promise((r) => setTimeout(r, A.slow)); return { display: "granted" }; }, requestPermissions: async () => ({ display: "granted" }),
    schedule: async (o) => { for (const n of o.notifications) A.pend[n.id] = { at: new Date(n.schedule.at).getTime(), body: n.body, trip: (n.extra || {}).tfTrip }; },
    cancel: async (o) => { for (const n of o.notifications) { delete A.pend[n.id]; A.off.push(n.id); } }, addListener: () => ({ remove() {} }) };
  const Share = { share: async (o) => { A.shares.push({ title: o.title, text: o.text }); if (A.abort) throw new Error("Share canceled"); return {}; } };
  const none = new Proxy({}, { get: () => async () => ({}) });
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "ios", PluginHeaders: [{ name: "LocalNotifications", methods: [] }], Plugins: {}, isPluginAvailable: () => false,
    registerPlugin: (n) => (n === "LocalNotifications" ? LN : n === "Share" ? Share : none), nativePromise: async () => ({}), addListener() {} };
  // Pictures and files go through the web share, which carries them (native.js).
  navigator.canShare = () => true;
  navigator.share = async (o) => { const f = o.files && o.files[0]; A.shares.push({ title: o.title, text: o.text, ics: f ? await f.text() : "" }); if (A.abort) throw new DOMException("x", "AbortError"); };
  try {
    localStorage.setItem("tf:lang", lang);
    localStorage.setItem("tf:appUpdateSeen", "99999:" + Date.now());   // no "new build" card over the map
    localStorage.setItem("tf:termsOk", JSON.stringify({ v: 99, at: Date.now() }));
    if (!sessionStorage.getItem("tf:alSeed")) { sessionStorage.setItem("tf:alSeed", "1"); for (const [k, v] of Object.entries(seed || {})) localStorage.setItem(k, v); }
  } catch {}
}
const unfold = (s) => String(s || "").replace(/\r\n /g, "").replace(/\\n/g, "\n").replace(/\\([,;\\])/g, "$1");

export async function alarmsCheck(h) {
  const { phone, step, SITE, wait, SPORTS, PHONE } = h;
  const kits = KITS.filter((k) => SPORTS.includes(k[0]));
  async function open(tz, lang, seed, time = "2027-01-02T18:00:00Z") {
    const p = await phone({ ...PHONE, timezoneId: tz }), { page } = p;
    await p.ctx.addInitScript(appPhone, { seed, lang, at: Date.parse(time) });
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 1500 }).catch(() => {});
    await page.keyboard.press("Escape").catch(() => {});
    return p;
  }
  const sportOn = async (page, sport, kit) => {
    await page.evaluate((s) => { const el = document.getElementById("sport"); if (el.value !== s || !document.body.classList.contains("sport-" + s)) { el.value = s; el.dispatchEvent(new Event("change")); } }, sport);
    await page.waitForFunction((k) => window.tfTrips && window.tfTrips[k], kit, { timeout: 20_000 });
  };
  // A tap on a plan's button, then what the card says and what the phone holds for that trip.
  const look = (page, kit) => page.evaluate((k) => {
    const el = [...document.querySelectorAll(".tp-plan")].find((x) => x.getClientRects().length), t = window.tfTrips[k].cur(), A = window.__al;
    return { text: el ? el.textContent.replace(/\s+/g, " ") : "", btns: el ? [...el.querySelectorAll("button[data-tp]")].map((b) => b.dataset.tp) : [], plan: (t && t.plan) || {}, id: t && t.id,
      pend: Object.values(A.pend).filter((x) => t && x.trip === t.id), last: A.shares[A.shares.length - 1] || {}, n: A.shares.length, boot: A.boot, off: A.off.length, held: Object.keys(A.pend).length };
  }, kit);
  const tap = async (page, what) => {
    await page.evaluate((w) => { const el = [...document.querySelectorAll(".tp-plan")].find((x) => x.getClientRects().length); el.open = true; el.querySelector(`[data-tp=${w}]`).click(); }, what);
    await wait(350);
  };
  // Jan 6, 4 p.m. and 8 p.m. in Vancouver, asked of the test browser: its time zone data may or may not know that BC stays
  // on UTC-7 in winter.
  let OUT = 0, HELP = "";

  let saved = null;
  {
    const p = await open("America/Vancouver", "en"), { page } = p;
    try {
      [OUT, HELP] = await page.evaluate(() => [new Date("2027-01-06T16:00").getTime(), new Date("2027-01-06T20:00").toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z")]);
      for (const [sport, kit, key] of kits) await step(p, sport, "Trip plan: its time zone, and the calendar alert told apart from the message", async () => {
        await sportOn(page, sport, kit);
        await page.evaluate((k) => { const T = window.tfTrips[k], t = T.newTrip(); t.name = "Alice Lake"; t.hut = { lat: 49.78, lon: -123.12, name: "Alice Lake", kind: "camp", tags: {} }; t.date = "2027-01-04"; t.nights = 2; T.start(t); }, kit);
        await page.waitForFunction(() => [...document.querySelectorAll(".tp-plan")].some((x) => x.getClientRects().length), null, { timeout: 10_000 });
        await tap(page, "plansend");
        const a = await look(page, kit);
        if (!/Back( at the (car|truck))? by Wed, Jan\.? 6, 4:00 p\.m\. \(Vancouver time\)/.test(a.last.text || "") || !/haven't heard from us by Wed, Jan\.? 6, 8:00 p\.m\. \(Vancouver time\): call 911/.test(a.last.text || ""))
          throw new Error(`the plan sent doesn't say whose clock its times are on: ${String(a.last.text).match(/.*Jan\.? 6.*/g)}`);
        if (/Their calendar alert:/.test(a.text) || !/The late alert for their calendar hasn't been sent\./.test(a.text)) throw new Error("only the message was sent, but the card speaks of a calendar alert the contact has");
        if (a.pend.length !== 1 || a.pend[0].at !== OUT) throw new Error(`the phone's reminder is wrong: ${JSON.stringify(a.pend)}`);
        await tap(page, "planics");
        const b = await look(page, kit), ics = unfold(b.last.ics);
        if (!ics.includes(`DTSTART:${HELP}`) || !/\(Vancouver time\)/.test(ics)) throw new Error("the calendar alert has the wrong time or no time zone");
        if (/overdue on a bikepacking/.test(ics)) throw new Error("the calendar alert of a mountain bike trip says bikepacking");
        if (!/Their calendar alert: ?Wed, Jan\.? 6, 8:00 p\.m\./.test(b.text)) throw new Error("the calendar alert was sent, but the card doesn't say when it rings");
        // One day longer: the new plan is sent, the alert in the contact's calendar still rings on the old day.
        await page.evaluate(() => [...document.querySelectorAll('.tp-card button[data-tp="n+"]')].find((x) => x.getClientRects().length).click());
        await wait(200);
        await tap(page, "plansend");
        const c = await look(page, kit);
        if (!/late alert already in their calendar still rings at the old time/.test(c.text)) throw new Error("the trip moved and only the message was sent again: the card doesn't say that the calendar alert is the old one");
        await tap(page, "planics");
        const d = await look(page, kit);
        if (/still rings at the old time|send the plan again/i.test(d.text)) throw new Error("both were sent again, but the card still asks for it");
        // I'm back by mistake, its message closed without sending, then one more day: the contact still has the alert (code review 2027-01-02).
        await page.evaluate(() => { window.__al.abort = true; });
        await tap(page, "safe"); await page.evaluate(() => { window.__al.abort = false; });
        await page.evaluate(() => [...document.querySelectorAll('.tp-card button[data-tp="n+"]')].find((x) => x.getClientRects().length).click());
        await wait(200); await tap(page, "plansend");
        const m = await look(page, kit);
        if (/hasn't been sent/.test(m.text) || !/late alert already in their calendar still rings at the old time/.test(m.text)) throw new Error("I'm back was never sent and the trip moved: the card forgot the calendar alert the contact has");
        await tap(page, "planics");
        await page.evaluate(() => [...document.querySelectorAll('.tp-card button[data-tp="n-"]')].find((x) => x.getClientRects().length).click()); await wait(200);
        await page.evaluate(() => [...document.querySelectorAll('.tp-card button[data-tp="n-"]')].find((x) => x.getClientRects().length).click());
        await wait(200); await tap(page, "safe");
        const e = await look(page, kit);
        if (!/^We're back from Alice Lake, .+ [ap]\.m\. You can delete the late alert\.$/.test(e.last.text || "")) throw new Error(`the I'm back message reads "${e.last.text}"`);
        await tap(page, "planics");   // told again for the steps below
        await page.evaluate((k) => window.tfTrips[k].close(), kit);
      }, 200);
      saved = await page.evaluate((keys) => { const o = {}; for (const k of keys) o["tf:" + k] = localStorage.getItem("tf:" + k); return o; }, kits.map((k) => k[2]));
    } finally { await p.ctx.close(); }
  }

  // The same trips on a phone that is now in Ontario, in French: the reminder keeps its moment.
  {
    const p = await open("America/Toronto", "fr", saved), { page } = p;
    try {
      for (const [sport, kit, key] of kits) await step(p, sport, "Trip plan in another time zone, and I'm back", async () => {
        await sportOn(page, sport, kit);
        await page.evaluate(([k, key]) => window.tfTrips[k].start(JSON.parse(localStorage.getItem("tf:" + key))[0]), [kit, key]);
        await page.waitForFunction((k) => Object.values(window.__al.pend).some((x) => x.trip === window.tfTrips[k].cur().id), kit, { timeout: 15_000 }).catch(() => {});
        await wait(300);
        const a = await look(page, kit);
        if (a.pend.length !== 1 || a.pend[0].at !== OUT) throw new Error(`three hours east, the reminder is at ${a.pend[0] ? new Date(a.pend[0].at).toISOString() : "nothing"} instead of the same moment (plan: sent ${a.plan.sent ? 1 : 0}, back ${a.plan.safe ? 1 : 0}, ${a.plan.out} ${a.plan.tz}; 2.6 s timer ran ${a.boot}, reminders taken off ${a.off}, held ${a.held})`);
        if (!/16 h/.test(a.text) || !/Ces heures sont à l'heure de Vancouver/.test(a.text)) throw new Error(`in another time zone the card doesn't say whose clock the return time is on: ${a.text.slice(0, 200)}`);
        if (sport === "ski" && await page.evaluate(() => [...document.querySelectorAll(".sk-note")].some((x) => x.getClientRects().length && /you ski or hike to|Check who runs it/.test(x.textContent)))) throw new Error("the cabin's description is in English on a French phone (seen in this step's picture, PR 1613)");
        if (!/^Alice Lake\u00a0: /.test(a.pend[0].body)) throw new Error(`the reminder's French colon: "${a.pend[0].body}"`);
        await tap(page, "plansend");
        const t = (await look(page, kit)).last.text || "";
        if (!/20 h \(heure de Vancouver\)/.test(t) || /time\)|haven't|Back (at|by)/.test(t)) throw new Error(`the plan in French: ${t.slice(0, 300)}`);
        await tap(page, "planics");
        if (!unfold((await look(page, kit)).last.ics).includes(`DTSTART:${HELP}`)) throw new Error("sent from another time zone, the calendar alert rings at another moment");
        // I'm back tapped while the reminder is still being set: it must not stay set. The share sheet closed without
        // sending: the plan keeps a way to tell the contact.
        await page.evaluate(() => { const A = window.__al; A.slow = 400; const el = [...document.querySelectorAll(".tp-plan")].find((x) => x.getClientRects().length); el.querySelector("[data-tp=plansend]").click(); });
        await wait(100);
        await page.evaluate(() => { window.__al.abort = true; });
        await tap(page, "safe"); await wait(700);
        const c = await look(page, kit);
        if (c.pend.length) throw new Error("I'm back was tapped and the phone still has its reminder");
        if (!c.btns.includes("safe") || !/n'a pas été envoyé/.test(c.text)) throw new Error("the message to the contact was closed without sending, and the plan has no way left to send it");
        await page.evaluate(() => { window.__al.abort = false; window.__al.slow = 0; });
        await tap(page, "safe");
        const d = await look(page, kit);
        if (d.n !== c.n + 1 || d.btns.includes("safe")) throw new Error("the message to the contact was sent, but the plan still asks for it");
        await page.evaluate((k) => window.tfTrips[k].close(), kit);
      }, 200);
    } finally { await p.ctx.close(); }
  }

  // A hiking trip marked back on another device while this phone is in Mountain biking: its reminder comes off here.
  if (SPORTS.includes("hike") && SPORTS.includes("mtb")) {
    const t = { id: "tback", name: "Alice Lake", date: "2027-01-04", nights: 2, people: 2, hut: { lat: 49.78, lon: -123.12, name: "Alice Lake", kind: "camp", tags: {} }, plan: { out: "2027-01-06T16:00", help: "2027-01-06T20:00", sent: 1, safe: 1, day: "2027-01-06" } };
    const p = await open("America/Vancouver", "en", { "tf:sport": '"mtb"', "tf:hikeTrips": JSON.stringify([t, { ...t, id: "told", name: "Elfin Lakes", plan: { ...t.plan, safe: 0 } }]), "tf:backSet:hike": '["tback"]' }), { page } = p;
    try {
      await step(p, "hike", "A trip marked back on another device loses its reminder whatever sport is open", async () => {
        await page.waitForFunction(() => !/tback/.test(localStorage.getItem("tf:backSet:hike") || ""), null, { timeout: 15_000 }).catch(() => { throw new Error("the trip is back, and this phone kept its reminder because Hiking isn't open"); });
      }, 200);
      await step(p, "hike", "A plan sent before time zones were kept says its zone when it is sent again", async () => {
        await sportOn(page, "hike", "hike");
        await page.evaluate(() => window.tfTrips.hike.start(JSON.parse(localStorage.getItem("tf:hikeTrips")).find((x) => x.id === "told")));
        await page.waitForFunction(() => [...document.querySelectorAll(".tp-plan")].some((x) => x.getClientRects().length), null, { timeout: 10_000 });
        const a = await look(page, "hike");
        if (/Their calendar alert|hasn't been sent/.test(a.text)) throw new Error("an older plan: the card claims to know whether the calendar alert was sent");
        await tap(page, "plansend");
        const b = await look(page, "hike");
        if (!/8:00 p\.m\. \(Vancouver time\): call 911/.test(b.last.text || "") || b.plan.tz !== "America/Vancouver") throw new Error("an older plan sent again has no time zone");
        // It may have had its calendar alert sent too: after the dates move, the card says so.
        await page.evaluate(() => [...document.querySelectorAll('.tp-card button[data-tp="n+"]')].find((x) => x.getClientRects().length).click());
        await wait(200); await tap(page, "plansend");
        const c = await look(page, "hike");
        if (/hasn't been sent/.test(c.text)) throw new Error("an older plan moved: the card says its calendar alert was never sent, which it can't know");
        await page.evaluate(() => window.tfTrips.hike.close());
      }, 200);
      // The trip's own time zone comes with its forecast, after the card is drawn: the card and the message name the same
      // one, and a trip moved to another zone asks to send its plan again (code review 2027-01-02).
      await step(p, "hike", "The card and the plan sent name the same time zone, and a new place's zone asks to send again", async () => {
        await page.route(/open-meteo/, async (r) => { await wait(900); await r.abort(); });
        await page.evaluate(() => { const T = window.tfTrips.hike, t = T.newTrip(); t.name = "Far trip"; t.hut = { lat: 45.5, lon: -78.6, name: "Far camp", kind: "camp", tags: {} }; t.date = "2027-01-04"; t.nights = 2; T.start(t); });
        await wait(150);
        await page.evaluate(() => { const t = window.tfTrips.hike.cur(); t.snap = { at: Date.now(), rows: [], end: "", tz: "America/Toronto" }; });
        await page.waitForFunction(() => /These times are Toronto time/.test([...document.querySelectorAll(".tp-plan")].map((x) => x.textContent).join(" ")), null, { timeout: 10_000 }).catch(() => { throw new Error("the forecast named the trip's zone, and the card still names the phone's"); });
        await tap(page, "plansend");
        const a = await look(page, "hike");
        if (!/8:00 p\.m\. \(Toronto time\)/.test(a.last.text || "")) throw new Error("the plan sent doesn't name the zone on the card");
        await page.evaluate(() => { const t = window.tfTrips.hike.cur(); t.snap = { ...t.snap, tz: "America/Halifax" }; [...document.querySelectorAll('.tp-card button[data-tp="p+"]')].find((x) => x.getClientRects().length).click(); });
        await wait(600);
        const b = await look(page, "hike");
        if (!/Halifax time/.test(b.text) || !/send the plan again/.test(b.text) || !b.pend[0] || b.pend[0].at !== a.pend[0].at - 36e5) throw new Error(`the trip moved one time zone east and its plan didn't follow: ${b.text.slice(300, 700)}`);
      }, 200);
      await step(p, "fish", "A trip moved on another device moves this phone's reminder whatever sport is open", async () => {
        const at = await page.evaluate(() => {
          localStorage.setItem("tf:fishingTrips", JSON.stringify([{ id: "tmoved", name: "Alice Lake", date: "2027-01-18", nights: 2, people: 2, hut: { lat: 49.78, lon: -123.12, name: "Alice Lake", kind: "camp", tags: {} },
            plan: { out: "2027-01-20T16:00", help: "2027-01-20T20:00", sent: 1, tz: "America/Vancouver", day: "2027-01-20" } }]));
          localStorage.setItem("tf:backSet:fish", '["tmoved"]');
          window.dispatchEvent(new CustomEvent("tf:settings-synced", { detail: ["fishingTrips"] }));
          return new Date("2027-01-20T16:00").getTime();
        });
        await page.waitForFunction((at) => Object.values(window.__al.pend).some((x) => x.trip === "tmoved" && x.at === at), at, { timeout: 12_000 }).catch(() => { throw new Error("the trip moved, and this phone kept the old reminder because Fishing isn't open"); });
      }, 200);
      await step(p, "cards", "Live location: sharing never stops before the Back by time", async () => {
        await page.waitForFunction(() => window.tfLive, null, { timeout: 10_000 });
        const r = await page.evaluate(() => {
          window.tfLive.open();
          const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event("change", { bubbles: true })); };
          set("lvHours", "4"); set("lvDue", "480"); const a = document.getElementById("lvHours").value;
          set("lvDue", "60"); set("lvHours", "2"); const b = document.getElementById("lvHours").value;
          document.querySelector("dialog.live [data-a=close]").click();
          return { a, b };
        });
        if (+r.a <= 8) throw new Error(`back in 8 h but sharing stops after ${r.a} h: nobody would see Overdue`);
        if (r.b !== "2") throw new Error(`back in 1 h, sharing for 2 h was changed to ${r.b} h`);
      }, 200);
    } finally { await p.ctx.close(); }
  }

  if (SPORTS.includes("moto")) {
    const p = await open("America/Vancouver", "en", { "tf:sport": '"moto"' }), { page } = p;
    try {
      await step(p, "moto", "Check-in alarm: no location, another sport opened, and the number where the rider is", async () => {
        await sportOn(page, "moto", "moto");
        await page.waitForFunction(() => window.tfMoto && window.tfMoto.smsTest && window.tfRide, null, { timeout: 15_000 });
        const r = await page.evaluate(async () => {
          const T = window.tfMoto, R = window.tfRide, was = R.riding, y = window.tfYouNow, out = {}, mins = [], set = (s) => { const el = document.getElementById("sport"); el.value = s; el.dispatchEvent(new Event("change")); };
          const NA = async (o) => { mins.push(o.mins); return { mins: o.mins, ringing: false, rangAt: 0 }; }, nap = (ms) => new Promise((ok) => setTimeout(ok, ms));
          try {
            await T.safeTest(null, { on: true, mins: 30, name: "Sam", phone: "+16045550123" });
            // No location at all, then Text now.
            window.tfYouNow = () => null;
            T.smsTest((u) => { out.sms = decodeURIComponent(u); });
            T.ringTest(60); document.querySelector(".mt-alarm [data-help]").click(); await nap(50);
            // The rider in BC, the map left over Japan.
            window.tfYouNow = () => ({ lat: 50.1, lon: -122.95 });
            window.tfLeaflet.setView([42.86, 140.7], 10, { animate: false });
            T.ringTest(60); out.tel = document.querySelector(".mt-alarm a[href^=tel]").getAttribute("href"); document.querySelector(".mt-alarm [data-ok]").click();
            window.tfLeaflet.setView([50.1, -122.95], 11, { animate: false });
            // A ride started in Adventure moto, then a look at the ski map.
            // (a ride carried on after the phone closed the app says its sport: navigate.js)
            R.riding = () => true; set("mtb"); await nap(200); window.dispatchEvent(new CustomEvent("tf:ride", { detail: { on: true, sport: "moto" } })); await T.naTest(NA); out.carried = mins[mins.length - 1];
            window.dispatchEvent(new CustomEvent("tf:ride", { detail: { on: false } })); set("moto"); await nap(300); window.dispatchEvent(new CustomEvent("tf:ride", { detail: { on: true } }));
            await T.naTest(NA); set("mtb"); await nap(300); out.other = mins[mins.length - 1];
            // An app build with no alarm of its own, another sport still open: a notification only when the ride's own fixes come.
            let set0 = 0; const LN = { checkPermissions: async () => ({ display: "granted" }), requestPermissions: async () => ({ display: "granted" }), schedule: async () => { set0++; }, cancel: async () => {} };
            await T.naTest(null); await T.safeTest(LN, { on: true, mins: 30 }); out.unfed = set0;
            T.rideFix([50.1, -122.95], 10); await T.safeTest(LN, { on: true, mins: 30 }); out.fed = set0;
            await T.safeTest(null, { on: true, mins: 30 }); await T.naTest(NA);
            R.riding = () => false; window.dispatchEvent(new CustomEvent("tf:ride", { detail: { on: false } })); await nap(100); out.end = mins[mins.length - 1];
          } finally { R.riding = was; window.tfYouNow = y; T.smsTest(null); await T.naTest(null); await T.safeTest(null, { on: false }); set("moto"); }
          return out;
        });
        if (!r.sms || !/^sms:\+16045550123/.test(r.sms) || !/I may need help/.test(r.sms) || !/doesn't have my location/.test(r.sms)) throw new Error(`with no location the alarm opened no text to the contact: ${r.sms}`);
        if (r.tel !== "tel:911") throw new Error(`the rider is in BC and the alarm offers ${r.tel}`);
        if (r.carried !== 30) throw new Error(`a moto ride carried on with another sport open has no check-in alarm (${r.carried})`);
        if (r.other !== 30) throw new Error(`another sport opened mid-ride turned the check-in alarm off (${r.other})`);
        if (r.unfed || r.fed !== 1) throw new Error(`another sport open in an older app build: ${r.unfed} notifications with no fixes coming, ${r.fed} with them`);
        if (r.end !== 0) throw new Error("the ride ended in another sport and the alarm stayed on");
      }, 200);
    } finally { await p.ctx.close(); }
  }
}
