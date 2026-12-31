// The app never steps back out of itself (the speed check left the page while switching sport, 2026-12-29 and 2026-12-30:
// a step back asked for before another one had landed, with a new entry in between). In a browser with a busy processor
// history.back() lands later, at the entry it was asked from; a second one is counted from there. The stand-in below does
// the same with a fixed delay. Also: a page opened over the map just then stays open. Run by scripts/phone-test.mjs.
export async function backOutCheck({ phone, step, SITE, wait }) {
  const p = await phone(), { page } = p;
  const slow = (ms) => page.evaluate((ms) => { window.__slow = ms; }, ms);
  const tab = (t) => page.evaluate((t) => document.querySelector(`#tabbar [data-nav="${t}"]`).click(), t);
  const here = async (when) => {
    const at = await page.evaluate(() => ({ mark: window.__mark === 1, state: history.state })).catch(() => ({}));
    if (!at.mark) throw new Error(`${when}: the app stepped back out of itself (now at ${page.url().replace(/^https?:\/\/[^/]+/, "")})`);
    return at;
  };
  await page.addInitScript(() => {
    let pushes = 0;
    const push = history.pushState, go = history.go;
    history.pushState = function (...a) { pushes++; return push.apply(this, a); };
    history.back = function () { const n = pushes; setTimeout(() => go.call(history, -(1 + pushes - n)), window.__slow || 0); };
  });
  const open = async () => {
    await page.goto(SITE + "support.html", { waitUntil: "load", timeout: 60_000 });   // a page to fall back on
    await page.goto(SITE + "index.html?nowelcome=1", { waitUntil: "load", timeout: 60_000 });
    await page.waitForFunction(() => window.tfNavSync && window.tfOver && window.tfLeaflet, null, { timeout: 30_000 });
    await wait(1500);
    await page.evaluate(() => { window.__mark = 1; });
  };
  await step(p, "app", "A slow step back never leaves the app", async () => {
    await open();
    await slow(5600);
    await tab("saved"); await wait(200); await tab("map");
    await wait(5150);   // over the 5 s it used to wait, and not landed yet
    await tab("saved"); await tab("map");
    await wait(6400);
    await here("a sheet opened and closed while a step back was on its way");
    // Back still closes a sheet, and stays in the app.
    await slow(0);
    await tab("saved"); await wait(400); await tab("map"); await wait(400);
    await tab("saved"); await wait(400);
    if (!(await here("a sheet open")).state) throw new Error("no step kept for Back with a sheet open");
    await page.evaluate(() => history.back()); await wait(500);
    await here("Back with a sheet open");
    if (await page.evaluate(() => document.querySelector('#tabbar [data-nav="map"]').getAttribute("aria-current") !== "true")) throw new Error("Back didn't close the sheet");
  }, 300);
  await step(p, "app", "A page opened over the map during a slow step back stays open", async () => {
    await open();
    await slow(700);
    await tab("saved"); await wait(200); await tab("map");
    await page.evaluate(() => window.tfOver.open("support.html"));
    await wait(1500);
    if (!(await page.evaluate(() => window.tfOver.isOpen()))) throw new Error("the page closed by itself when the step landed");
    // Closed and opened again at once, twice, then closed: back on the map, nothing left behind.
    for (let i = 0; i < 2; i++) { await page.evaluate(() => window.tfOver.leave("")); await page.waitForFunction(() => !window.tfOver.isOpen(), null, { timeout: 5000 }); await page.evaluate(() => window.tfOver.open("support.html")); }
    await wait(1500);
    if (!(await page.evaluate(() => window.tfOver.isOpen()))) throw new Error("a page opened again right after closing closed by itself");
    await page.evaluate(() => window.tfOver.leave("")); await wait(1800);
    if ((await here("pages opened and closed over the map")).state) throw new Error("a step was left behind in the browser's history");
  }, 300);
  await p.ctx.close();
}
