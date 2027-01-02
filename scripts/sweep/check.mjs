// Freezes found when every sport was timed (2027-01-01, a computer slowed 4 times; rule: nothing over 2 s). Called by
// scripts/phone-test.mjs: sweepCheck({ phone, step, SITE, wait, SPORTS, app }); app(ctx) plays the iPhone app. About 1.5 min.
//  - Adventure moto and Skiing, 3D in the app: the page stood still 3.4 s looking for what is at 2,600 points through the
//    flat map's trail lines. None of those looks may meet a line any more, and what covers the map is still found.
//  - Hiking, an area with many trails: 2.9 s of cleaning every name of the trail facts again for every trail.
//  - Adventure moto, Fuel & camp: the card waited for its layers.
//  - Adventure moto, Day ride: the first loop came with the last one, after 15 to 21 s.
//  - Mountain biking, Plan a route: 6 s, 2.5 of them waiting for a street server that had refused at once.
//  - Every sport: seven :has(...) rules made each small change restyle the whole page, 12 ms a time (50 on a slow phone).
//  - Old vs new photos: 3 to 5 s for the first ones, 6 to 12 s for all, asked one after the other.
//  - Opening: the row of map buttons jumped 66 px when the sport button came (seen in the same recordings).
//  - Skiing: Less exposed 3 to 26 s, My tours 3 s, most of it blank (alex's recordings of 2027-01-01, evening).
// Counted or played by the test, so a busy machine can't fail it.
const AT = [50.1, -122.95], UPD = "2027-01-01T00:00:00Z";

export async function sweepCheck({ phone, step, SITE, wait, SPORTS, app }) {
  const open = async (sport, setup, native) => {
    const p = await phone(), { page } = p;
    if (native) await app(p.ctx);
    if (setup) await setup(page);
    await p.ctx.addInitScript(({ at, sport }) => { try { localStorage.setItem("tf:view", JSON.stringify({ lat: at[0], lng: at[1], zoom: 13 })); localStorage.setItem("tf:sport", JSON.stringify(sport)); } catch {} }, { at: AT, sport });
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(300);
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForFunction((s) => document.body.classList.contains("sport-" + s), sport, { timeout: 20_000 });
    return p;
  };

  // alex's recordings of 2027-01-01, evening: Less exposed 26 s (3 to 5 s without Low Power Mode), My tours 3 s, most of it blank.
  if (SPORTS.includes("ski")) {
    const asked = [];
    // Files the finder reads: counted and kept away from the network.
    const p = await open("ski", async (page) => {
      await page.addInitScript(() => { try { localStorage.setItem("tf:map3dBy", '{"ski":false}'); } catch {} });
      await page.addInitScript(() => {   // where the Layers button sits, from its first moment
        window.__lb = [];
        const look = () => { const e = document.getElementById("layersBtn"), r = e && e.getBoundingClientRect(); if (r && r.width && window.__lb[window.__lb.length - 1] !== Math.round(r.x)) window.__lb.push(Math.round(r.x)); if (performance.now() < 20000) requestAnimationFrame(look); };
        requestAnimationFrame(look);
      });
      await page.route(/s3\.amazonaws\.com\/elevation-tiles-prod|tiles\.openfreemap\.org\/.*\.pbf/, (r) => { asked.push(r.request().url()); return r.fulfill({ status: 404, body: "" }); });
    }), { page } = p;
    try {
      await step(p, "sweep", "the buttons over the map don't jump sideways as the app opens", async () => {
        const r = await page.evaluate(() => ({ at: window.__lb, gap: !!document.getElementById("sportGap") }));
        if (r.at.length !== 1 || r.gap) throw new Error(`Layers sat at ${r.at.join(", then ")} px${r.gap ? ", and the sport button's empty place stays" : ""}`);
      }, 200);
      await step(p, "sweep", "Small saved files: looked for together and kept together, one that can't be read fails alone", async () => {
        const r = await page.evaluate(async () => {
          const F = window.tfFiles, real = IDBDatabase.prototype.transaction;
          let read = 0, write = 0;
          IDBDatabase.prototype.transaction = function (n, mode) { if (mode === "readwrite") write++; else read++; return real.apply(this, arguments); };
          try {
            const u = (i) => "https://sweep.test/" + i;
            // (bytes, not a Blob: the Safari engine's private window, which this test runs in, can't keep a Blob)
            const bytes = (t) => new TextEncoder().encode(t), text = (b) => new TextDecoder().decode(b);
            const put = Array.from({ length: 60 }, (_, i) => F.tilePut("sweep", u(i), bytes("file " + i), "text/plain", 1000));
            const early = await F.tileGet(u(7)), now = early ? text(early.b) : "";
            await Promise.all(put);
            const wrote = write;
            read = 0;
            const got = await Promise.all(Array.from({ length: 61 }, (_, i) => Promise.all([F.offline.match(u(i), true), F.tileGet(u(i))])));
            const texts = got.map(([, rec]) => (rec ? text(rec.b) : "none"));
            const looks = read;
            const bad = await F.tileGet({}).then((x) => x === undefined, () => false), good = await Promise.all([F.tileGet({}), F.tileGet(u(3))]).then((x) => !!x[1], () => false);
            return { now, wrote, looks, right: texts.every((t, i) => t === (i < 60 ? "file " + i : "none")) && got.every(([o]) => !o), bad, good };
          } finally { IDBDatabase.prototype.transaction = real; }
        });
        if (r.now !== "file 7") throw new Error("a file just handed over to be kept isn't found until it is written");
        if (!r.right) throw new Error("a file comes back as another one, or not at all");
        if (!r.bad || !r.good) throw new Error("one file that can't be looked up takes the others down with it");
        if (r.wrote > 6) throw new Error(`60 small files written in ${r.wrote} goes`);
        if (r.looks > 20) throw new Error(`61 files looked for in ${r.looks} goes`);
      }, 200);
      await step(p, "sweep", "Less exposed: the terrain round the points starts coming before the switch, and the switch starts the search at once", async () => {
        await page.waitForFunction(() => window.tfSki && window.tfSki.trip && window.tfSki.trip.loadJs, null, { timeout: 20_000 });
        const on = await page.evaluate(() => {
          try { localStorage.setItem("tf:termsOk", JSON.stringify({ v: 99, at: Date.now() })); } catch {}
          window.tfRiskOk = Object.assign(async () => true, { has: () => true });
          const b = document.getElementById("planMapBtn");
          if (b) b.click();
          return !!b;
        });
        if (!on) throw new Error("no Plan button");
        await wait(800);
        asked.length = 0;
        for (const at of [[50.17, -122.905], [50.1215, -122.828]]) { await page.evaluate((at) => { window.tfLeaflet.fire("click", { latlng: window.L.latLng(at) }); }, at); await wait(400); }
        for (let i = 0; i < 50 && !asked.some((u) => /\.pbf/.test(u)); i++) await wait(100);
        if (!asked.length) throw new Error("nothing asked for before the switch");
        const ms = await page.evaluate(async () => {
          const R = window.tfSkiRoute, b = document.getElementById("skSafeBtn") || document.querySelector('[data-p="safe"]');
          if (!R || !b) return b ? "no finder" : "no switch";
          const real = R.route, t = performance.now();
          const at = new Promise((ok) => { R.route = () => { ok(performance.now() - t); return Promise.resolve({ fail: "net" }); }; });
          const timer = window.setTimeout, waits = [];
          window.setTimeout = (f, w, ...a) => { waits.push(w || 0); return timer(f, w, ...a); };
          b.click();
          window.setTimeout = timer;
          await Promise.race([at, new Promise((ok) => timer(ok, 9000))]);
          R.route = real;
          // The time to the way is written down for the usage page (Less exposed took 26 s in that recording, in no log).
          const said = [], use = window.tfUse;
          window.tfUse = (...a) => { said.push(a); return use && use(...a); };
          R.route = async () => ({ line: [], legs: [], stats: {}, runs: [{ cls: 0, m: 100, at0: 0, at1: 1, pts: [[50.17, -122.905], [50.1215, -122.828]], mid: [50.15, -122.86] }], av: { none: true } });
          for (let i = 0; i < 2; i++) { b.isConnected ? b.click() : (document.getElementById("skSafeBtn") || document.querySelector('[data-p="safe"]')).click(); await new Promise((ok) => timer(ok, 300)); }
          for (let i = 0; i < 60 && !said.some((a) => a[1] === "less exposed"); i++) await new Promise((ok) => timer(ok, 100));
          window.tfUse = use; R.route = real;
          if (!said.some((a) => a[0] === "speed" && a[1] === "less exposed" && a[2] >= 0)) return "its time is not in the usage log";
          return waits.includes(600) ? "it still waits 0.6 s first" : "";
        });
        if (ms) throw new Error(ms);
      }, 200);
      await step(p, "sweep", "A tour's Highest box and its height line say the same highest point", async () => {   // 2,179 and 2,175 m (alex's recording 2027-01-01)
        await page.evaluate(() => new Promise((ok, no) => {
          const q = indexedDB.open("trail-finder-rides", 1);
          q.onupgradeneeded = () => { q.result.createObjectStore("rides", { keyPath: "id" }); q.result.createObjectStore("photos", { keyPath: "id" }).createIndex("rideId", "rideId"); q.result.createObjectStore("current", { keyPath: "id" }); };
          q.onerror = () => no(q.error);
          q.onsuccess = () => {
            const at = Date.now() - 86400000, points = Array.from({ length: 1601 }, (_, i) => [50.05 + i * 2e-5, -122.95, i === 801 ? 2179 : 1500 + (i < 801 ? i : 1600 - i) / 2, at + i * 5000, 5]);
            const t = q.result.transaction("rides", "readwrite");
            t.objectStore("rides").put({ id: "sweep-high", name: "Sweep", sport: "ski", start: at, end: at + 8e6, points, breaks: [], stats: { dist: 3500, moving: 8000, elapsed: 8000, climb: 680, descent: 680, max: 1 } });
            t.oncomplete = () => { q.result.close(); ok(); }; t.onerror = () => no(t.error);
          };
        }));
        const two = await page.context().newPage();
        try {
          await two.goto(SITE + "ride.html#ride/sweep-high");
          await two.waitForFunction(() => document.querySelector("#rStats .k, #rStats *") && document.querySelector(".prof-k"), null, { timeout: 15_000 });
          const r = await two.evaluate(() => ({ box: document.querySelector("#rStats").textContent.replace(/,/g, ""), line: document.querySelector(".prof-k").textContent.replace(/,/g, "") }));
          if (!/2179/.test(r.box) || !/2179 m high/.test(r.line)) throw new Error(`the box says ${r.box.slice(0, 160)}, the line ${r.line}`);
        } finally {
          await two.close();
          await page.evaluate(() => new Promise((ok) => { const q = indexedDB.open("trail-finder-rides", 1); q.onsuccess = () => { const t = q.result.transaction("rides", "readwrite"); t.objectStore("rides").delete("sweep-high"); t.oncomplete = () => { q.result.close(); ok(); }; }; }));
        }
      }, 200);
      await step(p, "sweep", "My tours: its page is ready while Saved shows, reads nothing before its tap, and is called My tours from the start", async () => {
        let pages = 0, tapped = false;
        const early = [], own = new URL(SITE).host;
        page.on("request", (q) => {
          if (/\/ride(\.html)?([?#]|$)/.test(q.url())) pages++;
          if (!tapped && /\/ride/.test(q.frame().url()) && (new URL(q.url()).host !== own || /supabase/.test(q.url()))) early.push(q.url().slice(0, 80));
        });
        // As signed in: the page kept ready must ask the account nothing either (review).
        const key = await page.evaluate(() => { const k = `sb-${new URL(window.tfAccount.url).host.split(".")[0]}-auth-token`; localStorage.setItem(k, JSON.stringify({ access_token: "a.b.c", refresh_token: "x", expires_at: 4e9, user: { id: "sweep" } })); return k; });
        await page.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.querySelector('#tabbar [data-nav="saved"]').click(); });
        await page.waitForFunction(() => { const f = document.querySelector("dialog > iframe"); return f && f.contentWindow.tfShown && f.contentDocument.readyState === "complete"; }, null, { timeout: 15_000 }).catch(() => { throw new Error("nothing is got ready while Saved shows"); });
        await wait(1500);
        tapped = true;
        const r = await page.evaluate(async () => {
          const d = document.querySelector("dialog > iframe").parentNode, q = (s) => d.querySelector("iframe").contentDocument.querySelector(s);
          const before = { open: d.open || window.tfOver.isOpen() || !!document.querySelector("#pageOver"), list: q("#rideList").children.length, title: q("#h1List").textContent };
          document.querySelector('[data-hub="tours"]').click();
          const shown = d.open && d.isConnected;
          for (let i = 0; i < 100 && !q("#rideList").children.length; i++) await new Promise((ok) => setTimeout(ok, 50));
          return { ...before, shown, filled: q("#rideList").children.length };
        });
        await page.evaluate((k) => localStorage.removeItem(k), key);
        if (early.length) throw new Error(`it asks the network before anyone opens it: ${early[0]}`);
        if (r.open) throw new Error("it opened by itself");
        if (r.list) throw new Error("it reads the tours before anyone opens it");
        if (r.title !== "My tours") throw new Error(`it is called "${r.title}" first`);
        if (!r.shown || !r.filled || pages !== 1) throw new Error(`the page kept ready isn't the one that shows (shown ${r.shown}, rows ${r.filled}, loaded ${pages} times)`);
        await page.evaluate(() => window.tfOver.leave(""));
        await page.waitForFunction(() => !document.querySelector("dialog > iframe"), null, { timeout: 5000 }).catch(() => { throw new Error("the page stays behind after it closes"); });
      }, 200);
    } finally { await p.ctx.close(); }
  }

  if (SPORTS.includes("moto")) {
    const p = await open("moto", null, true), { page } = p;
    try {
      await step(p, "sweep", "Fuel & camp shows its card first, then switches its layers on", async () => {
        await page.waitForSelector('#motoPane [data-act="stops"]', { state: "attached", timeout: 15_000 });
        const r = await page.evaluate(async () => {
          const on = () => JSON.parse(localStorage.getItem("tf:motoLayers2") || "[]").includes("camp"), b = document.querySelector('#motoPane [data-act="stops"]');
          if (on()) return { was: true };
          const map = window.tfLeaflet, real = map.addLayer;
          let added = 0;
          map.addLayer = function () { added++; return real.apply(this, arguments); };
          b.click();
          const now = { card: !document.getElementById("mtNear").hidden, layers: added };
          for (let i = 0; i < 100 && !added; i++) await new Promise((ok) => setTimeout(ok, 100));
          map.addLayer = real;
          b.click();
          return { ...now, then: added };
        });
        if (r.was) throw new Error("campsites were on before the tap: nothing to check");
        if (!r.card) throw new Error("the card isn't there right after the tap");
        if (r.layers) throw new Error("the tap switches the layers on before its card can show");
        if (!r.then) throw new Error("the layers never came on");
      }, 200);
      await step(p, "sweep", "Switching to Adventure moto doesn't go through all of Canada's campsites, or write every closure's card, again", async () => {
        const r = await page.evaluate(async () => {
          const t = window.tfMoto.trip, a = await t.campsOf(), b = await t.campsOf();
          for (let i = 0; i < 100 && !document.querySelector(".cl-pin"); i++) await new Promise((ok) => setTimeout(ok, 100));
          const pins = [];
          window.tfLeaflet.eachLayer((l) => { if (l.options.pane === "closures" && l.getPopup && l.getPopup()) pins.push(l); });
          const out = { kept: a === b, camps: a.length, pins: pins.length, written: pins.filter((l) => typeof l.getPopup().getContent() !== "function").length };
          if (pins.length && !out.written) { const d = document.createElement("div"); d.innerHTML = pins[0].getPopup().getContent()(pins[0]); out.card = (d.querySelector(".cl-pop h4") || {}).textContent || ""; }
          return out;
        });
        if (!r.kept) throw new Error(`the list of ${r.camps} campsites is made again each time it is asked for`);
        if (r.written) throw new Error(`${r.written} of ${r.pins} closure cards are written before anyone opens them`);
        if (r.pins && !r.written && !r.card) throw new Error("a closure's card has no title");
      }, 200);
      // Every sport loads every sport's styles, so one sport shows it. Chromium only: it counts what the browser restyled.
      if (p.ctx.browser().browserType().name() === "chromium") await step(p, "sweep", "a small change on the page doesn't make the browser restyle all of it", async () => {
        const b = p.ctx.browser();
        await wait(1500);
        await b.startTracing(page, { categories: ["devtools.timeline", "blink.user_timing"] });
        const all = await page.evaluate(() => {
          const read = () => getComputedStyle(document.querySelector("#tabbar")).color + document.body.offsetHeight;
          const el = document.createElement("div");
          document.querySelector("#motoPane").append(el);
          read();
          performance.mark("sweep-a");
          el.innerHTML = "<p>one</p>"; read();
          el.hidden = true; read();
          performance.mark("sweep-b");
          el.remove();
          return document.querySelectorAll("*").length;
        });
        const ev = JSON.parse((await b.stopTracing()).toString()).traceEvents, at = (n) => (ev.find((e) => e.name === n) || {}).ts;
        const from = at("sweep-a"), to = at("sweep-b"), did = ev.filter((e) => e.name === "UpdateLayoutTree" && e.ts >= from && e.ts <= to).map((e) => e.args.elementCount || 0);
        if (!from || !to || !did.length) throw new Error("the browser's own timeline wasn't read");
        if (Math.max(...did) > 400) throw new Error(`${Math.max(...did)} of ${all} elements restyled for one line of text: a style rule with :has(...) reaches the whole page (see the "on-" classes in index.html)`);
      }, 200);
      await step(p, "sweep", "Day ride shows the first loop while the others are still being asked about", async () => {
        const r = await page.evaluate(async () => {
          const t = window.tfMoto.trip, D = window.tfMotoDay, keep = { ...t };
          const S = [57.5, -125.5], off = (dn, de) => [S[0] + dn / 111.2, S[1] + de / (111.2 * Math.cos((S[0] * Math.PI) / 180))];
          const W = [off(40, 0), off(0, 40), off(-40, 0), off(0, -40)];
          const out = () => document.getElementById("mdOut"), cards = () => out() ? out().querySelectorAll(".md-loop").length : 0;
          const until = async (f, ms) => { for (const t0 = Date.now(); !f() && Date.now() - t0 < ms;) await new Promise((ok) => setTimeout(ok, 50)); return f(); };
          let go, asked = 0, most = 0, now = 0;
          const wx = window.tfWx, wxKeep = { ...wx };
          const finger = (e) => window.tfLeaflet.getContainer().dispatchEvent(new PointerEvent(e, { pointerId: 7, bubbles: true }));
          let was = null, drops = 0, wxGo;
          const wxLate = new Promise((ok) => (wxGo = ok));
          let end;   // the heights: the card is written once more after them
          const rest = new Promise((ok) => (go = ok)), last = new Promise((ok) => (end = ok));
          try {
            Object.assign(t, {
              ptsOf: async (k) => (k === "hot" ? W.map((w, i) => [w[0], w[1], "Spring " + "ABCD"[i], "", "t" + i]) : []), campsOf: async () => [], timesTo: async (S0, l) => l.map(() => null),
              getJ: async (u) => { if (/moto-scenic/.test(u)) return { roads: [] }; if (/sight\.json/.test(u)) return { list: [] }; throw new Error("HTTP 503"); },
              routeStyled: async (locs) => {
                most = Math.max(most, ++now);
                if (!asked) { finger("pointerdown"); window.tfLeaflet.stop(); was = window.tfLeaflet.getCenter(); }   // a finger on the map
                if (asked++) await rest;   // only the first one is answered
                now--;
                const w = locs[1], side = [w[0] + (w[1] - S[1]) * 0.3, w[1] + (S[0] - w[0]) * 0.6];
                return { pts: locs, line: [locs[0], w, side, locs[locs.length - 1]], parts: [], km: 120, time: 2.7 * 3600, ferry: false, legAt: [[0, 4]] };
              },
              checkLoop: async () => ({ pct: 30, longest: 0, closures: { items: [], failed: [] } }), heightsOf: () => last.then(() => []), calmDrop: () => { drops++; },
            });
            Object.assign(wx, { getChecked: async () => [{}], noteHtml: () => "<p>Note of this search</p>" });
            D.close(); D.open({ from: { ll: S, name: "Test start" } });
            document.querySelector('#mtDay [data-h="3"]').click();
            document.querySelector('#mtDay [data-st="mix"]').click();   // Most dirt puts its loops in order at the end
            document.querySelector("#mtDay [data-d=find]").click();
            await until(() => { const rk = document.querySelector("#tfRisk [data-rk=ok]"); if (rk) rk.click(); return asked; }, 10000);
            await until(cards, 5000);
            const stayed = window.tfLeaflet.latLngToContainerPoint(was).distanceTo(window.tfLeaflet.latLngToContainerPoint(window.tfLeaflet.getCenter())) < 2;
            const first = cards(), busy = !!out().querySelector(":scope > .md-wait"), open = !!out().querySelector("[data-open]");
            const card = out().querySelector(".md-loop");
            go();
            await until(() => cards() > 1, 15000);
            const kept = cards() > 1 && out().querySelector(".md-loop") === card;   // a tap on the first one isn't lost when the next comes in
            end();
            await until(() => !document.querySelector("#mtDay [data-d=find][disabled]"), 20000);
            const cols = [...out().querySelectorAll(".md-loop")].map((e) => e.style.getPropertyValue("--c"));
            const wait = !!out().querySelector(".md-wait"), note = out().textContent.includes("Note of this search");
            // The next search: its first loop comes without the last one's weather note.
            wx.getChecked = () => wxLate.then(() => []);
            document.querySelector("#mtDay [data-d=find]").click();
            finger("pointerdown"); window.tfLeaflet.fire("click", { latlng: window.tfLeaflet.getCenter() });   // a tap alone: the map still goes to the loop
            await until(() => !cards(), 3000); await until(cards, 10000);
            const old = !cards() || out().textContent.includes("Note of this search");
            const came = await until(() => window.tfLeaflet.getBounds().contains(S), 4000);
            return { came, stayed, drops, note, old, first, busy, open, kept, most, cols, wait };
          } finally { go(); end(); wxGo(); Object.assign(t, keep); Object.assign(wx, wxKeep); D.close(); }
        });
        if (!r.first) throw new Error("no loop on the card while the other ideas are still being asked about");
        if (!r.busy || !r.open) throw new Error("the first loop shows without its button, or nothing says the search goes on");
        if (!r.stayed) throw new Error("the first loop moves the map away under the rider's finger");
        if (!r.came) throw new Error("after a tap on the map, it doesn't go to the first loop any more");
        if (r.drops !== 2) throw new Error("a new search doesn't drop the questions of the one before");
        if (!r.note || r.old) throw new Error("the last search's weather note shows under the new search's loops");
        if (!r.kept) throw new Error("the first loop's card is written again when the next loop comes in");
        if (r.most !== 2) throw new Error(`the route server gets ${r.most} ideas at once, not 2`);
        if (r.cols.length < 2 || new Set(r.cols).size !== r.cols.length) throw new Error(`loops with a colour each expected: ${r.cols.join(", ")}`);
        if (r.wait) throw new Error("the card still says it is searching when it is done");
      }, 200);
      await step(p, "sweep", "Day ride: a new search doesn't wait behind the questions of the one before", async () => {
        const r = await page.evaluate(async () => {
          const t = window.tfMoto.trip, real = window.fetch;
          let out = 0, slow = true;
          window.fetch = (u, o = {}) => {
            if (!/sources_to_targets/.test(String(u))) return real(u, o);
            if (!slow) return Promise.resolve(new Response(JSON.stringify({ sources_to_targets: [[{ time: 60 }]] })));
            out++;
            return new Promise((ok, no) => o.signal && o.signal.addEventListener("abort", () => no(new Error("aborted"))));   // a route server that doesn't answer
          };
          try {
            const old = t.timesTo([50, -123], Array.from({ length: 100 }, (x, i) => [50 + i / 1000, -123]), "mix", { calm: 1 });
            await new Promise((ok) => setTimeout(ok, 50));
            slow = false; const asked = out;
            if (t.calmDrop) t.calmDrop();
            const late = (ms) => new Promise((ok) => setTimeout(() => ok("late"), ms));
            const got = await Promise.race([t.timesTo([50, -123], [[50.1, -123]], "mix", { calm: 1 }), late(1000)]);
            const before = await Promise.race([old, late(1000)]);
            return { asked, got, before };
          } finally { window.fetch = real; }
        });
        if (r.asked !== 3) throw new Error(`${r.asked} questions at a time, not 3`);
        if (r.got === "late" || !r.got[0] || r.got[0].t !== 60) throw new Error("the new search's first question waits behind the old ones");
        if (r.before === "late") throw new Error("the old search's questions never end");
      }, 200);
      await step(p, "sweep", "3D in the app: the page doesn't look through the flat map's lines to find its own buttons", async () => {
        const r = await page.evaluate(async () => {
          const map = window.tfLeaflet, L = window.L, c = map.getCenter(), box = map.getContainer().getBoundingClientRect();
          L.polygon([[c.lat - 1, c.lng - 1], [c.lat - 1, c.lng + 1], [c.lat + 1, c.lng + 1], [c.lat + 1, c.lng - 1]], { renderer: L.svg(), fillOpacity: 0.01 }).addTo(map);   // a line of the map's own everywhere
          const at = () => document.elementFromPoint(box.left + box.width / 2, box.top + box.height * 0.3);
          const before = (at() || {}).tagName, real = Document.prototype.elementFromPoint;
          let looks = 0, lines = 0;
          Document.prototype.elementFromPoint = function (x, y) { const e = real.call(this, x, y); looks++; if (e && e.tagName === "path" && e.closest(".leaflet-pane")) lines++; return e; };
          document.getElementById("btn3d").click();
          for (let i = 0; i < 300 && !document.documentElement.classList.contains("tf-under"); i++) await new Promise((ok) => setTimeout(ok, 100));
          Document.prototype.elementFromPoint = real;
          const o = window.__tm.opens.at(-1), g = o && o.under ? JSON.parse(o.under) : null, b = document.getElementById("btn3d").getBoundingClientRect();
          const cell = (x, y) => g && g.m[Math.floor(y / g.s) * g.c + Math.floor(x / g.s)];
          return { before, looks, lines, button: cell(b.left + b.width / 2, b.top + b.height / 2), map: cell(box.left + box.width / 2, box.top + box.height * 0.3), left: map.getContainer().hasAttribute("data-grid") };
        });
        if (r.before !== "path") throw new Error(`the test's own line isn't on the map (${r.before})`);
        if (r.looks < 1000) throw new Error(`native 3D didn't look for the page's buttons (${r.looks} looks)`);
        if (r.lines) throw new Error(`${r.lines} of ${r.looks} looks went through the flat map's lines`);
        if (r.button !== "0" || r.map !== "1") throw new Error(`the phone's map is told the 3D button is ${r.button === "0" ? "a button" : "map"} and the map is ${r.map === "1" ? "map" : "a button"}`);
        if (r.left) throw new Error("the flat map stays marked as hidden");
      }, 200);
    } finally { await p.ctx.close().catch(() => {}); }
  }

  if (SPORTS.includes("mtb")) {
    const A = [50.1005, -122.9505], B = [50.1055, -122.9455], asked = [], cors = { "access-control-allow-origin": "*" };
    let refused = 0;
    const p = await open("mtb", async (page) => {
      await page.route("**/data/mtb-*.json*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ v: 1, builtAt: UPD, routes: {}, ways: {} }) }));
      await page.route(/overpass/, (r) => { refused = refused || Date.now(); return r.fulfill({ status: 429, headers: cors, body: "" }); });
      await page.route(/api\.openstreetmap\.org\/api\/0\.6\/map\.json/, async (r) => { asked.push(Date.now()); await wait(300); await r.fulfill({ contentType: "application/json", headers: cors, body: JSON.stringify({ elements: [
        { type: "node", id: 1, lat: A[0], lon: A[1] }, { type: "node", id: 2, lat: A[0], lon: B[1] }, { type: "node", id: 3, lat: B[0], lon: B[1] },
        { type: "way", id: 10, nodes: [1, 2, 3], tags: { highway: "residential", name: "Test Street" } }] }) }).catch(() => {}); });
    }), { page } = p;
    try {
      await step(p, "sweep", "Plan a route: a street server that refuses is replaced at once, and the first point joins the streets that came in after it", async () => {
        const tap = (ll) => page.evaluate((a) => {
          const m = window.tfLeaflet, q = m.latLngToContainerPoint(a), b = m.getContainer().getBoundingClientRect(), x = q.x + b.left, y = q.y + b.top, e = document.elementFromPoint(x, y);
          for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) e.dispatchEvent(new (t[0] === "p" ? PointerEvent : MouseEvent)(t, { bubbles: true, cancelable: true, clientX: x, clientY: y, view: window, detail: 1 }));
        }, ll);
        await page.evaluate(() => window.tfLeaflet.setView([50.095, -122.948], 14, { animate: false }));
        await page.evaluate(() => document.getElementById("planBtn").click());
        await page.locator("#tfRisk [data-rk=ok]").click({ timeout: 3000 }).catch(() => {});
        await page.waitForFunction(() => { const e = [...document.querySelectorAll("button, a")].find((x) => x.offsetParent && /tap points on the map/i.test(x.textContent)); if (e) e.click(); return !!e; }, null, { timeout: 10_000 });
        await wait(300);
        await tap(A);
        for (let i = 0; i < 100 && !asked.length; i++) await wait(100);
        if (!asked.length || !refused) throw new Error("no street server was asked");
        if (asked[0] - refused > 2000) throw new Error(`the next server was asked ${asked[0] - refused} ms after the first one refused`);
        for (let n = -1; n !== asked.length;) { n = asked.length; await wait(1500); }   // every square in
        await tap(B);
        const text = () => page.evaluate(() => [...document.querySelectorAll("[id*=plan], [class*=plan]")].filter((e) => e.offsetParent).map((e) => e.textContent).join(" "));
        let t = "";
        for (let i = 0; i < 100 && !/off mapped|Test Street/.test(t); i++) { await wait(100); t = await text(); }
        if (!/Test Street/.test(t) || /off mapped/.test(t)) throw new Error(`the two points aren't joined by the street between them: ${t.slice(0, 120)}`);
        await page.evaluate(() => document.getElementById("planBtn").click());   // closed again
        await wait(600);
      }, 200);
    } finally { await p.ctx.close().catch(() => {}); }
  }

  if (SPORTS.includes("hike")) {
    const YEARS = 24, cors = { "access-control-allow-origin": "*" }, PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    let now = 0, most = 0, hold = true, busy = false;
    const p = await open("hike", async (page) => {
      // 24 releases, two in a row with the same photo: 12 photos. How deep each photo goes isn't answered until the test says so.
      await page.route(/waybackconfig\.json/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(Object.fromEntries(Array.from({ length: YEARS }, (_, i) => [String(i + 1), {
        itemTitle: `World Imagery (Wayback ${2015 + Math.floor(i / 4)}-${["02", "05", "08", "11"][i % 4]}-01)`, itemURL: `https://wayback.maptiles.arcgis.com/tile/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/${i + 1}/{level}/{row}/{col}`, metadataLayerUrl: "" }]))) }));
      await page.route(/wayback\.maptiles\.arcgis\.com/, async (r) => {
        const m = /tilemap\/(\d+)\/(\d+)\//.exec(r.request().url());
        if (!m) return r.fulfill({ status: 200, contentType: "image/png", headers: cors, body: PNG }).catch(() => {});
        if (busy && +m[1] === YEARS) return r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: '{"error":{"code":503}}' }).catch(() => {});
        if (+m[2] > 17) { for (let i = 0; hold && i < 300; i++) await wait(100); } else { now++; most = Math.max(most, now); await wait(250); now--; }
        return r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify({ data: [1], select: [+m[1] % 2 ? +m[1] : +m[1] - 1] }) }).catch(() => {});
      });
    }), { page } = p;
    try {
      await step(p, "sweep", "Old vs new photos: the years are asked several at a time, every photo is found once, and they show before how deep they go is known", async () => {
        await page.waitForFunction(() => !!window.tfPhotoSlider, null, { timeout: 15_000 });
        await page.evaluate(() => window.tfPhotoSlider.open());
        await page.waitForSelector(".leaflet-psNew-pane img.leaflet-tile-loaded", { state: "attached", timeout: 10_000 }).catch(() => { throw new Error("no photo shows until the archive has said how deep it goes"); });
        await page.waitForFunction(() => /Drag the/.test(document.getElementById("psNote").textContent), null, { timeout: 15_000 });
        const nums = await page.evaluate(() => [...document.querySelectorAll("#psOld option")].map((o) => +o.value));
        if (nums.join() !== Array.from({ length: YEARS / 2 }, (_, i) => YEARS - 1 - 2 * i).join()) throw new Error(`the list isn't every photo once, newest first: ${nums.join()}`);
        if (most < 4) throw new Error(`the archive is asked ${most} at a time`);
        hold = false;
        await page.evaluate(() => window.tfPhotoSlider.setOn(false));
        // The newest year's answer is an error: no list that starts years back and calls that the newest.
        busy = true;
        await page.evaluate(() => { document.getElementById("psNote").textContent = ""; window.tfLeaflet.setView([50.2, -122.8], 13, { animate: false }); window.tfPhotoSlider.open(); });
        // The words as they were seen: a map still settling asks again, and read a moment later they said "Finding…" (PR 1609, 2027-01-02).
        const note = await page.waitForFunction(() => { const t = document.getElementById("psNote").textContent; return /Couldn't reach the photo archive|Drag the|missing here/.test(t) ? t : ""; }, null, { timeout: 15_000 }).then((h) => h.jsonValue());
        if (!/Couldn't reach the photo archive/.test(note)) throw new Error(`with no answer for the newest photo the bar says "${note}"`);
        await page.evaluate(() => window.tfPhotoSlider.setOn(false));
      }, 200);
    } finally { hold = false; await p.ctx.close().catch(() => {}); }
  }

  if (SPORTS.includes("hike")) {
    const N = 400, E = 3000, json = (r, body) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
    const way = (i) => { const a = 50.06 + (i % 20) * 0.004, o = -123 + Math.floor(i / 20) * 0.005; return { id: 9100000 + i, t: { highway: "path", foot: "designated", name: `Test Walk ${i}` }, g: [[a, o], [a + 0.001, o + 0.001], [a + 0.002, o + 0.001]], k: [] }; };
    const p = await open("hike", async (page) => {
      await page.route("**/data/hike-wh.json*", (r) => json(r, { v: 1, rules: 8, builtAt: UPD, at: Date.parse(UPD), box: [49.9, -123.3, 50.4, -122.6], w: Array.from({ length: N }, (_, i) => way(i)), r: [], pk: [] }));
      await page.route("**/data/trail-info.json*", (r) => json(r, { src: { t: { name: "Test Park", url: "https://bcparks.ca/", c: AT, r: 30000 } },
        // the same name twice: the one near the trail counts, and the first of those
        hikes: [{ s: "t", n: ["Test Walk 7"], c: [60, -130], r: 1000, level: "Easy", text: "" }, { s: "t", n: ["Other", "The Test-Walk 7"], level: "Easy", text: "" }, { s: "t", n: ["Other", "Test  walk, 7"], level: "Moderate to difficult", text: "" },
          { s: "t", n: ["Test Walk 7"], level: "Easy", text: "" }, ...Array.from({ length: E }, (_, i) => ({ s: "t", n: [`Somewhere else ${i}`], level: "Easy", text: "" }))] }));
      // How many names are cleaned (hike.js's fold is the only one that swaps this pattern)
      await page.addInitScript(() => { const real = String.prototype.replace; window.__folds = 0; String.prototype.replace = function (a, b) { if (a instanceof RegExp && a.source === "[^a-z0-9]+" && b === " ") window.__folds++; return real.call(this, a, b); }; });
    });
    try {
      await step(p, "sweep", "Hiking, many trails at once: the trail facts' names are read once, and the park's own grade still wins", async () => {
        const seven = () => p.page.evaluate(() => { const h = window.tfHike.hikesNear([50.088, -123], 60000).find((x) => x.name === "Test Walk 7"); return h ? { g: h.g, by: h.gFrom && h.gFrom.by, n: window.tfHike.hikesNear([50.088, -123], 60000).length } : null; });
        let h = null;
        for (let i = 0; i < 80 && !(h && h.by); i++) { h = await seven().catch(() => null); await wait(250); }
        if (!h) throw new Error("the test's trails aren't there");
        if (h.g !== 3 || h.by !== "Test Park") throw new Error(`the park's grade isn't the trail's: ${JSON.stringify(h)}`);
        const folds = await p.page.evaluate(() => window.__folds);
        if (folds > 50_000) throw new Error(`${folds} names cleaned for ${N} trails and ${E} trail facts`);
      }, 200);
    } finally { await p.ctx.close().catch(() => {}); }
  }
}
