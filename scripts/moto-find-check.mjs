// The phone test's check of a ride described in plain words (moto-find.js, Adventure moto).
// alex 2026-12-22: "I would like for the user to describe what type of ride they want to do and it propose it. Example: I
// want to ride some fsr on top of a ridge in the alpine or subalpine with epic view". Before moto-find.js those words were
// read as a route from "i want" to "ride some fsr". With made-up roads around a start: the ridge road that has everything
// asked comes first, a closed one leads with its closure and has no Plan this ride (rule 13), one that no motorcycle route
// reaches isn't listed, and the card is there within 2 s.
export async function motoFindCheck(page) {
  const r = await page.evaluate(async () => {
    const F = window.tfMotoFind, t = window.tfMoto && window.tfMoto.trip;
    if (!F || !t) return { err: "moto-find.js didn't load" };
    const Q = "I want to ride some fsr on top of a ridge in the alpine or subalpine with epic view";
    const reads = {
      [Q]: "high,ridge,view", "alpine ridge road with views near Pemberton": "alp,ridge,view@Pemberton", "ride near Rogers Pass with big views": "view@Rogers Pass",
      "gravel road beside a lake from Lillooet": "lake@Lillooet", "somewhere above treeline within 80 km of Revelstoke": "alp@Revelstoke",
      "Je veux rouler une piste sur une crête avec une belle vue près de Chicoutimi": "ridge,view@Chicoutimi",
      "views near Lac La Hache": "view@Lac La Hache", "alpine ride near 100 Mile House": "alp@100 Mile House", "Views near Big White": "view@Big White", "ridge road on Vancouver Island": "ridge@Vancouver Island", "a ride to Whistler with views": "view@Whistler",
      "Ridge road near Pemberton on Saturday": "ridge@Pemberton", "Alpine ride near Hope in August": "alp@Hope", "i want to explore near squamish with views": "view@squamish", "Lake views around Whistler": "lake,view@Whistler", "ridge road not far from a lake": "lake,ridge",
      // asked not to have it
      "Alpine ridge without rough or steep roads": "alp,ridge-climb,rough",
      "ridge ride not in the alpine": "ridge-alp", "ridge road, no camping": "ridge-camp", "crête alpine sans montée près de Québec": "alp,ridge-climb@Québec",
      // names and the other questions keep their own answers
      "Dirt route under 300 km near Kamloops": "", "Whistler to Lillooet and back, paved": "", "Duffey Lake": "", "Gas and camping near Lillooet": "", "High Line Road": "", "Lake of the Woods": "", "3-day dirt trip from Kamloops": "",
    };
    const wrong = Object.entries(reads).map(([q, w]) => { const x = F.read(q), g = x ? x.want.slice().sort().join() + (x.not.length ? "-" + x.not.slice().sort().join() : "") + (x.place ? "@" + x.place : "") : ""; return g === w ? "" : `"${q}" read as "${g}", expected "${w}"`; }).filter(Boolean);
    const mi = F.read("ridge ride 50 miles from Kamloops"), big = F.read("ridge ride 1,000 km, 90 minutes");
    if (!mi || Math.round(mi.away) !== 80 || !big || big.km !== 1000 || big.hours !== 1.5) wrong.push(`miles, thousands or minutes: ${JSON.stringify([mi && mi.away, big && big.km, big && big.hours])}`);
    const hr = F.read("Alpine ridge within 30 min of Hope");
    if (!hr || hr.hours || !hr.away || hr.place !== "Hope") wrong.push(`"within 30 min of Hope" is how far, not how long: ${JSON.stringify(hr && [hr.hours, hr.away, hr.place])}`);
    const T = window.tfToday, c0 = window.tfLeaflet.getCenter(), S = [c0.lat, c0.lng];
    const keep = { fetch: window.fetch, timesTo: t.timesTo, wayTo: t.wayTo, checkLoop: t.checkLoop, planAsk: t.planAsk, you: T && T.you }, planned = [];
    const enc = (pts) => {
      let o = "", a = 0, b = 0;
      const put = (v) => { v = v < 0 ? ~(v << 1) : v << 1; while (v >= 32) { o += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } o += String.fromCharCode(v + 63); };
      for (const p of pts) { const x = Math.round(p[0] * 1e5), y = Math.round(p[1] * 1e5); put(x - a); put(y - b); a = x; b = y; }
      return o;
    };
    const road = (n, dn, de, x) => ({ n, km: 5, r: 1, t: 1, vw: 80, dn: 800, vk: 3, el: [1200, 2100], up: 700, op: 60, sg: { rg: [0.2, 0.9], al: [0.4, 1], su: [0, 0.4], vk: [0.3, 0.9] },
      g: enc([[S[0] + dn, S[1] + de], [S[0] + dn + 0.02, S[1] + de + 0.02], [S[0] + dn + 0.04, S[1] + de + 0.02]]), ...x });
    const roads = [road("Valley Road", 0.02, 0.02, { vw: 30, dn: 0, vk: undefined, el: [600, 700], up: 50, sg: {} }), road("Test Ridge Road", 0.1, 0.1, { rg: 3, al: 2, su: 2 }),
      road("Closed Ridge Road", -0.15, 0.1, { rg: 3, al: 2, su: 2 }), road("Unchecked Ridge Road", 0.2, 0.1, { rg: 3, al: 2, su: 2 }), road("Far Ridge Road", 0.12, 0.3, { rg: 3, al: 2, su: 2 }), road("Unreached Ridge Road", 0.05, -0.1, { rg: 4, al: 3, su: 1 })];
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), el = () => document.getElementById("mtFind");
    try {
      const key = `${Math.floor(S[0])}_${Math.floor(S[1])}`, js = (o) => Promise.resolve(new Response(JSON.stringify(o)));
      window.fetch = (u, ...a) => (/moto-views\/index/.test(String(u)) ? js({ v: 1, built: "2026-12-20T00:00:00Z", cells: { [key]: 6 } }) : /moto-views\//.test(String(u)) ? js({ v: 1, roads }) : keep.fetch.call(window, u, ...a));
      t.timesTo = async (S0, l) => l.map((q) => (q[1] < S[1] || q[1] > S[1] + 0.25 ? { t: null } : { t: 2400, off: 0 }));
      t.wayTo = async (S0, q) => (q[1] < S[1] ? { t: null } : { t: 3000, off: 0 });
      t.checkLoop = async (x) => (x.line[0][0] > S[0] + 0.15 ? { pct: 100, longest: 5, closures: null } : { pct: 100, longest: 5, closures: { items: x.line[0][0] < S[0] ? [{ type: "area", stop: true, label: "Motor vehicle closure: Test Area", p: x.line[0] }] : [], failed: [] } });
      t.planAsk = (o) => { planned.push(o); };
      if (T) T.you = () => ({ lat: S[0], lng: S[1] });
      // Closed before the answer came: nothing opens on its own.
      window.tfAsk.open(Q); document.querySelector("dialog.ask-dlg[open]").close(); await wait(1500);
      const late = !!(el() && !el().hidden);
      const t0 = performance.now();
      window.tfAsk.open(Q);
      while (performance.now() - t0 < 8000 && !(el() && !el().hidden)) await wait(30);
      const ms = performance.now() - t0;
      for (let i = 0; i < 60 && !(el() && el().querySelector(".mf-shut") && !el().querySelector("[data-plan][disabled]")); i++) await wait(100);
      const cards = el() ? [...el().querySelectorAll(".mf-ride")].map((c) => ({ n: c.querySelector("h4").textContent.trim(), shut: c.firstElementChild.matches(".mf-shut") ? c.firstElementChild.textContent.trim() : "", plan: !!c.querySelector("[data-plan]"), yes: c.querySelectorAll(".mf-fit .y").length })) : [];
      const isl = F.regionOf("vancouver island"); if (!isl || !isl.in) wrong.push("Vancouver Island isn't kept to the island");
      const b = el() && el().querySelector("[data-plan]");
      if (b) b.click();
      const note = el() && el().querySelector(".mf-part") ? el().querySelector(".mf-part").textContent : "";
      return { wrong, late, note, ms, cards, planned: planned.map((o) => ({ n: o.pts.length, loop: o.loop })), dlg: !!document.querySelector("dialog.ask-dlg[open]") };
    } finally {
      window.fetch = keep.fetch; Object.assign(t, { timesTo: keep.timesTo, wayTo: keep.wayTo, checkLoop: keep.checkLoop, planAsk: keep.planAsk });
      if (T) T.you = keep.you;
      F.close();
      const d = document.querySelector("dialog.ask-dlg[open]"); if (d) d.close();
    }
  });
  if (r.err) throw new Error(r.err);
  if (r.wrong.length) throw new Error(`the words of a ride are misread: ${r.wrong.join("; ")}`);
  if (r.late) throw new Error("the rides opened after the Ask window was closed");
  const c = r.cards, shut = c.find((x) => /Closed/.test(x.n));
  if (!c.length) throw new Error("a ride described in the search bar listed no road");
  if (c[0].n !== "Test Ridge Road" || c[0].yes !== 3) throw new Error(`the road with everything asked should come first: ${JSON.stringify(c)}`);
  if (c.some((x) => /Unreached/.test(x.n))) throw new Error("a road no motorcycle route reaches is listed");
  // The router's quick table says "no way" to most points over about 100 km of road: a full route is asked before a road is dropped.
  if (!c.some((x) => /Far/.test(x.n))) throw new Error(`a far road that a full route reaches isn't listed: ${JSON.stringify(c)}`);
  if (!shut || !/Motor vehicle closure/.test(shut.shut) || shut.plan) throw new Error(`a closed road must lead with its closure and offer no plan: ${JSON.stringify(c)}`);
  if (!/not fully checked.*Unchecked Ridge Road/i.test(r.note) || /Test Ridge/.test(r.note)) throw new Error(`a road whose closures couldn't be checked should be named, and only that one: "${r.note}"`);
  if (r.ms > 2000) throw new Error(`the rides took ${Math.round(r.ms)} ms to show (2 s at most)`);
  if (r.dlg || !r.planned.length || r.planned[0].n < 3 || !r.planned[0].loop) throw new Error(`Plan this ride should plan there, along the road and back: ${JSON.stringify(r)}`);
}
