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
    const del = { eq: () => del, in: () => ask(null) }, sel = { eq: () => sel, maybeSingle: async () => { const g = w.wait ? await w.wait : w.had; return { data: g ? { grade: g } : null }; } };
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
    // Another trail's card up meanwhile; back on the first one before the server answered.
    const other = { id: 8, osmType: "way", tags: {} }, queue = () => JSON.parse(localStorage.getItem("tf:gradeQueue") || "{}");
    tap("green"); await tick();
    if ((queue().w7 || {}).grade !== "green") bad.push("a grade not in yet is only in memory: closing the app loses it");
    window.tfGrades.show(other); await tick();
    tap("pro"); await tick();
    if (w.calls.length !== 5) bad.push("a grade waiting for its answer holds back the next trail's");
    window.tfGrades.show(trail); is("back on a trail still waiting", "green", /^$/);
    await tick(); w.calls[3].answer("Failed to fetch"); await tick();
    is("signal lost", "green", /No signal: saved/);
    if ((queue().w7 || {}).grade !== "green") bad.push("signal lost: the grade is gone");
    // Refused with its card closed: said in the app's note.
    window.tfToast = (m) => { w.toast = m; };
    w.calls[4].answer("refused"); await tick();
    if (!/Couldn't save/.test(w.toast || "")) bad.push("refused with its card closed: nothing said");
    if (window.tfGrades.of(8)) bad.push("refused with its card closed: still counted");
    // Tapped before the rider's grade from before has come: that late answer never takes the new one's place.
    w.had = "blue"; let go; w.wait = new Promise((r) => { go = r; });
    window.tfGrades.show({ id: 9, osmType: "way", tags: {} }); await tick();
    tap("black"); await tick(); w.calls[5].answer(); await tick();
    go("blue"); await tick();
    is("the grade from before comes late", "black", /Your grade is in/);
    return bad;
  });
}
