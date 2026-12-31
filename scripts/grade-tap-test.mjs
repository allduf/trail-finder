// A trail grade shows at the tap, not once the server has answered (alex 2026-12-31, from a reel of speed tips: the
// buttons went grey until then, about 0.2 s on a good network and longer on a weak one). Run by phone-test.mjs, about 1 s:
// grades.js alone on an empty page, with a server played by the test.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export async function gradeTapProblems(page, root) {
  const src = await readFile(join(root, "grades.js"), "utf8");
  await page.evaluate(() => {
    document.body.innerHTML = '<div id="riderGrade"></div>';
    const w = window.__g = { calls: [], had: null };
    const ask = (grade) => new Promise((ok) => w.calls.push({ grade, answer: (message) => { if (!message) w.had = grade; ok({ error: message ? { message } : null }); } }));
    const del = { eq: () => del, in: () => ask(null) }, sel = { eq: () => sel, maybeSingle: async () => ({ data: w.had ? { grade: w.had } : null }) };
    const client = { from: () => ({ upsert: (rows) => ask(rows[0].grade), delete: () => del, select: () => sel }) };
    window.tfAccount = { enabled: true, user: { id: "me" }, client, load: async () => client, url: "", key: "" };
  });
  await page.addScriptTag({ content: src });
  return page.evaluate(async () => {
    const bad = [], w = window.__g, tick = () => new Promise((r) => setTimeout(r, 20)), box = document.getElementById("riderGrade");
    const on = () => (box.querySelector('[aria-pressed="true"]') || { dataset: {} }).dataset.g || "none", said = () => box.querySelector(".rg-msg").textContent;
    const is = (what, grade, words) => { if (on() !== grade || !words.test(said())) bad.push(`${what}: shows ${on()}, "${said()}"`); };
    const trail = { id: 7, osmType: "way", tags: { name: "Test" } };
    window.tfGrades.show(trail); await tick();
    const tap = (g) => { const b = box.querySelector(`[data-g="${g}"]`); if (b.disabled) bad.push(`${g} can't be tapped`); b.click(); };
    const n = () => (window.tfGrades.of(7) || { n: 0 }).n;
    tap("blue");
    is("at the tap", "blue", /^$/);
    if (n() !== 1) bad.push(`at the tap ${n()} riders, not 1`);
    await tick(); tap("black"); is("a second tap", "black", /^$/);
    await tick();
    if (w.calls.length !== 1) bad.push("two grades went up at the same time: the older one could land last");
    w.calls[0].answer(); await tick();
    is("the first one in, the second not yet", "black", /^$/);
    w.calls[1].answer("refused"); await tick();
    is("the second one refused", "blue", /Couldn't save/);
    if (n() !== 1 || window.tfGrades.of(7).d !== "blue") bad.push("a refused grade is still counted");
    tap("blue"); is("taken back", "none", /^$/);
    await tick(); w.calls[2].answer(); await tick();
    is("taken back, in", "none", /taken back/);
    tap("green"); await tick();
    window.tfGrades.show({ id: 8, osmType: "way", tags: {} }); await tick();
    w.calls[3].answer("Failed to fetch"); await tick();
    if (!(JSON.parse(localStorage.getItem("tf:gradeQueue") || "{}").w7 || {}).grade) bad.push("signal lost with another trail's card up: the grade is gone");
    return bad;
  });
}
