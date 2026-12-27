// A double tap on Stop never drops a ride, and a ride not saved can still be saved for 7 days.
// alex 2026-12-27 (iPhone, a ski day): Stop then Don't save were tapped 0.3 s apart (Don't save shows where Stop was) and
// the whole tour was deleted. Run by phone-test.mjs; needs a page whose browser context has a location.
export async function droppedRideProblems({ page, ctx }, SITE) {
  const bad = [], wait = (ms) => page.waitForTimeout(ms);
  const yes = (d) => d.accept().catch(() => {});
  page.on("dialog", yes);
  // [the ride being recorded, rides kept after Don't save, saved rides], each as its number of points
  const stored = () => page.evaluate(() => new Promise((ok, no) => {
    const r = indexedDB.open("trail-finder-rides", 1);
    r.onerror = () => no(r.error);
    r.onsuccess = () => {
      const t = r.result.transaction(["rides", "current"]), a = t.objectStore("current").getAll(), b = t.objectStore("rides").getAll();
      t.oncomplete = () => { r.result.close(); const n = (l) => l.map((x) => x.points.length); ok({ now: n(a.result.filter((x) => x.id === "current")), kept: n(a.result.filter((x) => x.dropped)), saved: n(b.result) }); };
    };
  }));
  const asking = () => page.evaluate(() => { const a = document.getElementById("navAsk"); return !!document.querySelector(".app.riding") && !a.hidden; });
  let lat = 50.1163;
  const record = async () => {
    await page.evaluate(() => window.tfRide.start());
    await page.waitForSelector(".app.riding", { timeout: 10_000 });
    for (let i = 0; i < 4; i++) { lat += 0.00015; await ctx.setGeolocation({ latitude: lat, longitude: -122.9574, accuracy: 5 }); await wait(1100); }
    await page.evaluate(() => { const t = document.getElementById("navTip"); if (t) t.hidden = true; });
  };
  const tapTwice = async () => {   // two taps on the same spot, as a finger does, as far apart as alex's (0.34 s)
    const b = await page.locator("#navStop").boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
    await page.mouse.click(x, y); await wait(250); await page.mouse.click(x, y); await wait(1500);
  };
  try {
    await ctx.addInitScript(() => { try { localStorage.setItem("tf:sport", JSON.stringify("ski")); localStorage.setItem("tf:termsOk", JSON.stringify({ v: 99, at: Date.now() })); } catch {} });
    await page.goto(SITE, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForFunction(() => window.tfRide && window.tfRide.start, null, { timeout: 30_000 });
    await record();
    await tapTwice();
    if (!(await asking())) bad.push("a double tap on Stop dropped the ride instead of asking");
    else {
      await wait(500);
      await page.click("#navDrop");
      await page.waitForSelector("#navSaved.on #navUndrop", { timeout: 5000 }).catch(() => bad.push("Don't save doesn't say the ride is kept, with Save it"));
    }
    let s = await stored();
    if (s.now.length || s.kept.length !== 1 || s.kept[0] < 2) { bad.push(`after Don't save the ride isn't kept on the phone (${JSON.stringify(s)})`); return bad; }
    // Save it in the note
    await page.click("#navUndrop", { timeout: 5000 });
    await page.waitForFunction(() => /saved/.test((document.getElementById("navSaved") || {}).textContent || "") && !document.getElementById("navUndrop"), null, { timeout: 10_000 }).catch(() => {});
    s = await stored();
    if (s.kept.length || s.saved.length !== 1) bad.push(`Save it in the note didn't save the ride (${JSON.stringify(s)})`);
    // The same from My rides, later
    await record();
    await page.click("#navStop"); await wait(900); await page.click("#navDrop");
    await page.waitForSelector("#navUndrop", { timeout: 5000 });
    await page.goto(SITE + "ride.html#rides", { waitUntil: "domcontentloaded", timeout: 60_000 });
    const save = page.locator("#droppedBox .banner button").first();
    await save.waitFor({ timeout: 10_000 }).catch(() => {});
    if (!(await save.isVisible())) { bad.push("My rides doesn't list the ride that wasn't saved"); return bad; }
    await save.click();
    await page.waitForSelector("#viewSave:not([hidden]) #saveBtn", { timeout: 5000 });
    await page.click("#saveBtn");
    await page.waitForSelector("#viewRide:not([hidden])", { timeout: 10_000 });
    s = await stored();
    if (s.now.length || s.kept.length || s.saved.length !== 2) bad.push(`Save it in My rides didn't save the ride (${JSON.stringify(s)})`);
  } finally { page.off("dialog", yes); }
  return bad;
}
