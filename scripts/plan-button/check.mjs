// The Plan button on the map (alex 2026-12-25: "My friend told me he tryed to create a ski route and had a hard time to
// find how to place points on the map to create a route"). What the look at iPhone size saw: nothing on the map said a
// route can be drawn, the Ski page's Plan a tour was 470 px under the screen, and This spot's "Plan a tour from here" was
// more than a full screen down its card. Each step fails without the button.
// Called by scripts/phone-test.mjs with its own helpers: planButtonCheck({ phone, step, SITE, wait, SPORTS, DESK }).
const HAS = { mtb: "Plan a route", ski: "Plan a tour", hike: "Plan a hike", moto: "Plan a route" };
const BAR = { mtb: ".plan-bar", ski: ".sk-planbar", hike: "#hkPlan, #hkPlanBar", moto: ".mt-planbar" };

export async function planButtonCheck({ phone, step, SITE, wait, SPORTS, DESK, PART }) {
  for (const desk of PART === "computer" ? [true] : PART === "phone" ? [false] : [false, true]) {
    const p = await phone(desk ? DESK : undefined), { page } = p;
    const seen = () => page.evaluate(() => {
      const b = document.getElementById("planMapBtn"); if (!b || !b.getClientRects().length) return null;
      const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, top = document.elementFromPoint(x, y);
      const hit = [...document.querySelectorAll("#sportMapBtn, #layersBtn, #btn3d")].some((o) => { const q = o.getBoundingClientRect(); return q.width && q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top; });
      return { in: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, top: !!top && b.contains(top), hit, h: r.height, say: b.getAttribute("aria-label"), text: b.innerText.trim() };
    });
    try {
      await page.addInitScript(() => { try { localStorage.setItem("tf:sport", JSON.stringify("mtb")); } catch {} });
      await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
      await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
      await page.keyboard.press("Escape").catch(() => {});
      for (const sp of SPORTS) await step(p, "planbutton", `${desk ? "Computer: " : ""}Plan on the map: ${sp}`, async () => {
        await page.evaluate((s) => { const el = document.getElementById("sport"); if (el.value !== s) { el.value = s; el.dispatchEvent(new Event("change")); } }, sp);
        await page.evaluate((s) => window.tfLoadSport && window.tfLoadSport(s), sp);
        await wait(1500);
        // On the flat map: 3D drawn in software keeps a test computer busy, and the button is the same there.
        await page.evaluate(() => { const b = document.querySelector("#btn3d[aria-pressed=true]"); if (b) b.click(); });
        if (!desk) await page.evaluate(() => { const t = document.querySelector("#tabbar [data-nav=map]"); if (t) t.click(); });
        await wait(500);
        const b = await seen();
        if (!HAS[sp]) { if (b) throw new Error("a sport with no route planner shows a Plan button"); return; }
        if (!b) throw new Error("no Plan button on the map");
        if (!b.in || !b.top || b.hit) throw new Error(`the Plan button is ${!b.in ? "cut off" : b.hit ? "on another button" : "covered"}`);
        if (!desk && b.h < 44) throw new Error(`the Plan button is only ${b.h} px high`);
        if (b.say !== HAS[sp]) throw new Error(`the Plan button says "${b.say}" to a screen reader`);
        if (b.text !== (desk ? HAS[sp] : "Plan") && !(desk && b.text.endsWith(HAS[sp]))) throw new Error(`the Plan button reads "${b.text}"`);
        // One tap: the planner is there within 2 s (after its agreement the first time, risk.js).
        await page.evaluate(() => { window.__pb = 0; });
        await page.click("#planMapBtn", { timeout: 5000 });
        const ok = page.locator("#tfRisk [data-rk=ok]");
        await ok.waitFor({ state: "visible", timeout: 2500 }).then(() => ok.click(), () => {});
        await page.locator(BAR[sp]).locator("visible=true").first().waitFor({ state: "visible", timeout: 2000 }).catch(() => { throw new Error("the planner didn't open in one tap"); });
        if (await seen()) throw new Error("the Plan button stays while planning");
        await page.evaluate((s) => { ({ mtb: () => document.querySelector(".app.planning") && window.tfPlan.close && window.tfPlan.close(), ski: () => document.querySelector(".sk-planbar [data-p=done]").click(), hike: () => document.querySelector("#hkPlanBar [data-pb=done]").click(), moto: () => document.getElementById("mtPlanDone").click() })[s](); }, sp);
        if (sp === "mtb") await page.evaluate(() => { const d = document.getElementById("planDone"); if (d) d.click(); });
        await wait(700);
        if (!(await seen())) throw new Error("the Plan button didn't come back after Done");
      }, 200);
      if (SPORTS.includes("ski")) {
        const flat = (r) => r.fulfill({ status: 200, contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: FLAT });
        await page.route("https://s3.amazonaws.com/elevation-tiles-prod/**", flat);
        await page.evaluate(() => { const el = document.getElementById("sport"); if (el.value !== "ski") { el.value = "ski"; el.dispatchEvent(new Event("change")); } });
        const KEPT = [[50.06, -122.95], [50.05, -122.94]];
        const pts = () => page.evaluate(() => JSON.parse(localStorage.getItem("tf:skiPlan") || "[]"));
        await step(p, "planbutton", `${desk ? "Computer: " : ""}Plan a tour from here is at the top of This spot, and starts a new tour`, async () => {
          await wait(1500);
          // A tour made and kept before: the new one must not go on from its end.
          await page.evaluate((k) => window.tfSki.trip.planSet(k), KEPT);
          await page.locator("#tfRisk [data-rk=ok]").click({ timeout: 1500 }).catch(() => {});   // the tour agreement, if not given yet
          await page.waitForFunction(() => (JSON.parse(localStorage.getItem("tf:skiTours") || "[]")).length > 0, null, { timeout: 8000 }).catch(() => { throw new Error("the first tour wasn't kept"); });
          await wait(2500);   // the tour's own card settles first: it closes This spot as it is picked
          await page.evaluate(() => window.tfSkiSpot(50.09, -122.99));
          await page.locator("#skSpot").waitFor({ state: "visible", timeout: 5000 }).catch(() => { throw new Error("This spot's card didn't open"); });
          await wait(1500);
          const r = await page.evaluate(() => { const b = document.querySelector("#skSpot [data-act=plan]"), q = b.getBoundingClientRect(), z = document.getElementById("skSpotZone").getBoundingClientRect();
            const t = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return { n: document.querySelectorAll("#skSpot [data-act=plan]").length, on: !!t && b.contains(t), after: q.top >= z.bottom - 1, first: q.bottom <= document.getElementById("skSpotGround").getBoundingClientRect().top + 1, y: Math.round(q.top) }; });
          if (r.n !== 1) throw new Error(`Plan a tour from here is on the card ${r.n} times`);
          if (!r.on) throw new Error(`Plan a tour from here isn't in view on the card (at ${r.y} px)`);
          // Above the terrain and the forecast, not only in view: a card whose forecast hasn't loaded is short enough to show its end.
          if (!r.first) throw new Error("Plan a tour from here sits under the terrain and the forecast");
          if (!r.after) throw new Error("Plan a tour from here sits above the rules at this spot");
          await page.click("#skSpot [data-act=plan]");
          await wait(500);
          const now = await pts();
          if (now.length !== 1 || Math.abs(now[0][0] - 50.09) > 0.001) throw new Error(`the tour has ${now.length} points, not just the spot tapped`);
          const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("tf:skiTours"))[0].pts.length);
          if (kept !== 2) throw new Error("the tour kept before was changed");
          // Undo to nothing, once more: the tour kept before must not come back to be changed.
          await page.evaluate(() => { for (let i = 0; i < 3; i++) document.querySelector(".sk-planbar [data-p=undo]").click(); });
          if ((await pts()).length) throw new Error("Undo in a new tour brought back the tour kept before");
          await page.evaluate(() => document.querySelector(".sk-planbar [data-p=done]").click());
        }, 200);
        await step(p, "planbutton", `${desk ? "Computer: " : ""}Plan on the map starts a new tour, with nothing open over the map`, async () => {
          await page.evaluate((k) => window.tfSki.trip.planSet(k), KEPT);   // a tour just made, still showing
          await wait(2500);
          const kept = () => page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem("tf:skiTours")).map((t) => t.pts.length)));
          const was = await kept();
          await page.evaluate(() => { document.getElementById("sportMapBtn").click(); document.getElementById("planMapBtn").click(); });
          await wait(500);
          if (!(await page.evaluate(() => document.getElementById("sportMenu").hidden))) throw new Error("the Sport menu stays open over the map while planning");
          if ((await pts()).length) throw new Error("the tour made before is still being drawn");
          await page.evaluate(() => { window.tfLeaflet.fire("click", { latlng: window.L.latLng(50.09, -122.99) }); });
          await page.evaluate(() => document.querySelector(".sk-planbar [data-p=done]").click());
          await wait(300);
          if ((await kept()) !== was) throw new Error(`the saved tours changed: ${was} points, now ${await kept()}`);
          // That lone point doesn't start the next tour either.
          await page.evaluate(() => document.getElementById("planMapBtn").click());
          await wait(300);
          if ((await pts()).length) throw new Error("a point left over from before starts the new tour");
          await page.evaluate(() => document.querySelector(".sk-planbar [data-p=done]").click());
        }, 200);
      }
    } finally { await p.ctx.close(); }
  }
}
// A height tile of one flat height (terrarium 0 m), so no step waits on the network.
const FLAT = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNoYGD4DwADhAGAq6m0TAAAAABJRU5ErkJggg==", "base64");
