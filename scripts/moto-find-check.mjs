// The phone test's check of a ride described in plain words (moto-find.js, Adventure moto).
// alex 2026-12-22: "I would like for the user to describe what type of ride they want to do and it propose it. Example: I
// want to ride some fsr on top of a ridge in the alpine or subalpine with epic view". Before moto-find.js those words were
// read as a route from "i want" to "ride some fsr". With made-up roads around a start: the ridge road that has everything
// asked comes first, a closed one isn't offered: it is named under the rides with its closure (rule 13), one that no motorcycle route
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
      "Ridge road near Pemberton on Saturday": "ridge@Pemberton", "Alpine ride near Hope in August": "alp@Hope", "i want to explore near squamish with views": "view@squamish", "Lake views around Whistler": "lakev@Whistler", "ridge road not far from a lake": "lake,ridge",
      // How riders really write it (2026-12-22, about 160 descriptions tried by region: a third of the first ones weren't understood).
      "epic mountain ride this weekend": "mtn", "ride to an old mine": "mine", "fire tower road near lillooet": "tower@lillooet", "ride to a fire lookout": "tower", "twisty fsr": "twist", "ridge line": "ridge", "remote road with no traffic": "remote",
      "gravel along harrison lake": "lake@harrison lake", "ride high above okanagan lake": "lakev@okanagan lake", "fsr above kelowna with a lake view": "lakev@kelowna", "coastal dirt road with ocean views": "sea,seav", "snow free ride with a view": "low,view",
      "mountain pass on dirt between whistler and lillooet": "pass@whistler and lillooet", "best fsr views in bc": "view@British Columbia", "gravel road in kananaskis": "@kananaskis", "not too far, high, dirt, view": "high,view", "remote lake with camping near 100 mile house": "camp,lake,remote@100 mile house",
      "anything in the alpine open to dirt bikes around Smithers?": "alp@Smithers", "want to see some mountains and not see anyone all day": "mtn,remote", "ride up to a ski hill lookout in summer": "view", "technical rocky trail for my 500 exc": "rough", "gravel road to a lighthouse nova scotia": "light@Nova Scotia",
      "où aller faire de la moto en montagne": "mtn", "monter en haut d'une montagne": "high", "chemin sans trafic avec vue sur le fleuve": "remote,seav", "chemin de gravier dans les Chic-Chocs": "@Chic-Chocs", "un petit chemin de bois au bord d'un lac": "lake", "pas de roche, juste de la belle gravelle avec vue": "easy,view",
      "un endroit haut avec une vue sur les montagnes proche de Québec": "high,view@Québec", "gros bin de garnotte à Mont-Laurier": "@Mont-Laurier", "belle place pour faire de la moto aventure dans Lanaudière": "@Lanaudière", "chemin de terre au Québec avec une belle vue": "view@Québec",
      "alpine ride near Lake Louise": "alp@Lake Louise", "views near north bay": "view@north bay", "views near Hope, Ontario": "view@Hope", "ridge ride in northern bc": "ridge@British Columbia", "views between Hope and Princeton this weekend": "view@Hope and Princeton", "waterfalls near Nelson": "fall@Nelson", "loop around okanagan lake on dirt": "lake@okanagan lake",
      // asked not to have it
      "Alpine ridge without rough or steep roads": "alp,ridge-climb,rough",
      "ridge ride not in the alpine": "ridge-alp", "ridge road, no camping": "ridge-camp", "crête alpine sans montée près de Québec": "alp,ridge-climb@Québec",
      // alex 2027-01-01: "by the Frazer river" was looked for around a place near Kelowna, "from where I am now" from Whistler left out
      "I want to goo ride some ridge by the Frazer river from where I am now": "ridge,river@Frazer river", "ridge ride by the Fraser river near Lillooet": "ridge,river@Lillooet", "ridge by the fraser river near lillooet": "ridge,river@lillooet", "ridge by the Fraser River in BC": "ridge,river@British Columbia", "chemin le long de la rivière Chaudière": "river@rivière Chaudière", "ride to Gold River with views": "view@Gold River",
      // names and the other questions keep their own answers
      "Dirt route under 300 km near Kamloops": "", "Whistler to Lillooet and back, paved": "", "Duffey Lake": "", "Gas and camping near Lillooet": "", "High Line Road": "", "Lake of the Woods": "", "3-day dirt trip from Kamloops": "", "ADV routes near Revelstoke": "", "200 km dirt loop from Kamloops": "", "campsite near pemberton": "", "hot springs near Pemberton": "",
    };
    const wrong = Object.entries(reads).map(([q, w]) => { const x = F.read(q), g = x ? x.want.slice().sort().join() + (x.not.length ? "-" + x.not.slice().sort().join() : "") + (x.place ? "@" + x.place : "") : ""; return g === w ? "" : `"${q}" read as "${g}", expected "${w}"`; }).filter(Boolean);
    const mi = F.read("ridge ride 50 miles from Kamloops"), big = F.read("ridge ride 1,000 km, 90 minutes");
    if (!mi || Math.round(mi.away) !== 80 || !big || big.km !== 1000 || big.hours !== 1.5) wrong.push(`miles, thousands or minutes: ${JSON.stringify([mi && mi.away, big && big.km, big && big.hours])}`);
    const hr = F.read("Alpine ridge within 30 min of Hope");
    if (!hr || hr.hours || !hr.away || hr.place !== "Hope") wrong.push(`"within 30 min of Hope" is how far, not how long: ${JSON.stringify(hr && [hr.hours, hr.away, hr.place])}`);
    const more = [["two hours of gravel with a view", (x) => x.hours === 2], ["a quick ride with a view after work", (x) => x.hours === 2.5 && x.now], ["fall colours ride in Algonquin", (x) => x.miss.join() === "fall colours"], ["chemin de terre au Québec avec une belle vue", (x) => x.prov === "Québec"],
      ["un chemin avec une vue près de Québec", (x) => !x.prov], ["mountain views west of calgary", (x) => x.dir === "W" && x.place === "calgary"], ["best adv ride near Nelson BC with a mountain pass", (x) => x.place === "Nelson" && x.prov === "British Columbia"], ["views near Hope, Ontario", (x) => x.prov === "Ontario"], ["ridge ride in northern bc", (x) => x.dir === "N"], ["two day trip with alpine views near Nelson", (x) => !x.hours], ["le plus haut chemin près de Québec", (x) => x.top],
      ["dirt road between Nelson and Creston", (x) => x.btw && !x.ab]];
    more.push(["I want to goo ride some ridge by the Frazer river from where I am now", (x) => x.here && x.river === "Frazer" && x.left.length < 2], ["ridge near Pemberton", (x) => !x.here && !x.river], ["une crête près de Pemberton, à partir d'ici", (x) => x.here], ["gravel along a wild river", (x) => !x.river], ["ridge by the fraser river near lillooet", (x) => x.river && !x.riverOnly], ["ridge ride by the Fraser River in July", (x) => x.riverOnly && x.place === "Fraser River"], ["ridge by the Fraser River in BC", (x) => x.river && !x.riverOnly && x.prov === "British Columbia"]);
    for (const [q, ok] of more) { const x = F.read(q); if (!x || !ok(x)) wrong.push(`"${q}": ${JSON.stringify(x)}`); }
    const T = window.tfToday, c0 = window.tfLeaflet.getCenter(), S = [c0.lat, c0.lng];
    const keep = { fetch: window.fetch, timesTo: t.timesTo, wayTo: t.wayTo, checkLoop: t.checkLoop, planAsk: t.planAsk, tyou: t.you, you: T && T.you }, planned = [];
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
    let set = roads;
    const LONG = "I want to go ride some ridge by the Fraser River from where I am now, on dirt as much as possible, with a big view and a campsite";
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), el = () => document.getElementById("mtFind");
    try {
      const key = `${Math.floor(S[0])}_${Math.floor(S[1])}`, js = (o) => Promise.resolve(new Response(JSON.stringify(o)));
      window.fetch = (u, ...a) => (/moto-views\/index/.test(String(u)) ? js({ v: 2, built: "2026-12-20T00:00:00Z", cells: { [key]: 6 } }) : /moto-views\//.test(String(u)) ? js(/places/.test(String(u)) ? { v: 1, places: [["Penticton", 49.5, -119.593, 2], ["Hope", 49.38, -121.44, 2], ["Hope", 46.1, -81.2, 1]] } : { v: 1, roads: set }) : keep.fetch.call(window, u, ...a));
      t.timesTo = async (S0, l) => l.map((q) => (q[1] < S[1] || q[1] > S[1] + 0.25 ? { t: null } : { t: 2400, off: 0 }));
      t.wayTo = async (S0, q) => (q[1] < S[1] ? { t: null } : { t: 3000, off: 0 });
      // Every road from our list goes to the check as a dirt road with its name, { dirt: { name } } (the same place as Day
      // ride's { calm }): without it each one waits for the router's surfaces.
      let named = true;
      t.checkLoop = async (x, l, o) => (named = named && !!(o && o.dirt && o.dirt.name), x.line[0][0] > S[0] + 0.15 ? { pct: 100, longest: 5, closures: null } : { pct: 100, longest: 5, closures: { items: x.line[0][0] < S[0] ? [{ type: "area", stop: true, label: "Motor vehicle closure: Test Area", p: x.line[0] }] : [], failed: [] } });
      t.planAsk = (o) => { planned.push(o); };
      if (T) T.you = () => ({ lat: S[0], lng: S[1] });
      // The road list starts loading when the search opens, not after the question (2026-12-22: 2.1 s for a first answer on the live site).
      F.fresh(); let early = 0; const mock = window.fetch;
      window.fetch = (u, ...a) => { if (/moto-views\/index/.test(String(u))) early++; return mock(u, ...a); };
      window.tfAsk.open(""); await wait(200); document.querySelector("dialog.ask-dlg[open]").close(); window.fetch = mock;
      if (!early) wrong.push("opening the search didn't start loading the road list");
      // Closed before the answer came: nothing opens on its own.
      window.tfAsk.open(Q); document.querySelector("dialog.ask-dlg[open]").close(); await wait(1500);
      const late = !!(el() && !el().hidden);
      // Asked from the "Tap the map where you start" bar, as alex did: the bar goes and the sheet comes up with the rides.
      window.tfMoto.hub("plan"); await wait(300);
      const bar = document.querySelector(".mt-planbar"), ta = bar.querySelector("textarea, input"), phone = matchMedia("(max-width: 760px)").matches;
      const whole = (b, where) => { if (!b || b.scrollHeight > b.clientHeight + 1 || b.scrollWidth > b.clientWidth + 1) wrong.push(`the words typed aren't all shown in ${where}`); };
      if (bar.hidden || !ta.offsetHeight) wrong.push("Plan a route didn't open its bar");
      ta.value = LONG; ta.dispatchEvent(new Event("input", { bubbles: true })); whole(ta, "Plan a route's bar");
      const t0 = performance.now();
      window.tfAsk.open(Q);
      while (performance.now() - t0 < 8000 && !(el() && !el().hidden)) await wait(30);
      const ms = performance.now() - t0;
      await wait(400);
      if (!bar.hidden) wrong.push("the Tap the map where you start bar stays over the rides");
      const seen = el() && el().getBoundingClientRect();
      if (phone && seen && seen.top > innerHeight - 120) wrong.push("the rides opened under the sheet left down");
      for (let i = 0; i < 60 && !(el() && el().querySelector(".mf-shut") && el().querySelectorAll(".mf-ride").length && !el().querySelector("[data-plan][disabled]")); i++) await wait(100);
      const cards = el() ? [...el().querySelectorAll(".mf-ride")].map((c) => ({ n: c.querySelector("h4").textContent.trim(), plan: !!c.querySelector("[data-plan]"), yes: c.querySelectorAll(".mf-fit .y").length })) : [];
      const out = el() && el().querySelector(".mf-shut") ? el().querySelector(".mf-shut").textContent.trim() : "", from = el() ? el().textContent : "";
      if (!/To get there from/.test(from)) wrong.push("the riding time doesn't say where it is counted from");
      // "Change the words" opens the box with them, whole, and asks nothing until sent.
      el().querySelector("[data-f=again]").click(); await wait(250);
      const again = document.querySelector("dialog.ask-dlg[open] .ask-in");
      if (!again || again.value !== Q || /Reading|Looking/.test(document.querySelector("dialog.ask-dlg").textContent)) wrong.push("Change the words should open them to change, not ask again");
      whole(again, "the Ask window");
      document.querySelector("dialog.ask-dlg").close();
      const isl = F.regionOf("vancouver island"); if (!isl || !isl.in) wrong.push("Vancouver Island isn't kept to the island");
      const b = el() && el().querySelector("[data-plan]");
      if (b) b.click();
      const note = el() && el().querySelector(".mf-part") ? el().querySelector(".mf-part").textContent : "";
      // A town is found with no search server (Calgary, Penticton and Carcross weren't found when it was slow), and Hope BC is the one in BC.
      const pen = F.placeOf && (await F.placeOf("penticton")), hope = F.placeOf && (await F.placeOf("hope", "Ontario"));
      if (!pen || Math.abs(pen.c[0] - 49.5) > 0.1) wrong.push(`Penticton wasn't found: ${JSON.stringify(pen)}`);
      if (!hope || hope.c[1] < -90) wrong.push(`Hope in Ontario: ${JSON.stringify(hope)}`);
      // The road with what was asked first, by what is on it and beside it; and near Montréal, where nothing is near the treeline, the highest roads.
      const low = { vw: 20, dn: 100, vk: undefined, el: [100, 200], up: 60, sg: {}, rm: 1 }, plain6 = [0, 1, 2, 3, 4, 5].map((i) => road(`Plain ${i}`, 0.05 * i, 0.1, low));
      const first = async (q, x) => {
        F.score && (set = [...plain6, road("The One", 0.12, 0.05, { ...low, ...x })]);
        F.fresh && F.fresh();
        const a = await F.find(F.read(q), { c: S, name: "Test", region: true, R: 100 }); F.show(); await wait(60);
        const h = el().querySelector(".mf-ride"); return a && a.n && h ? `${h.querySelector("h4").textContent.trim()}: ${[...h.querySelectorAll(".mf-fit .y")].map((l) => l.textContent.trim()).join(", ")}` : `nothing (${JSON.stringify(a)})`;
      };
      for (const [q, x, w] of [["ride to an old mine", { on: { mine: "Old Mine" } }, /Old mine/], ["gravel along the ocean", { se: 4, wa: 4 }, /Beside the sea/], ["remote road with no traffic", { rm: 40 }, /Far from towns/], ["gravel road with ocean view", { sv: 3 }, /sea in sight/], ["dirt road with a nice view", { sv: 3, dn: 300 }, /Wide view/], ["somewhere high up", { el: [500, 760] }, /higher roads around here/]]) {
        const g = await first(q, x); if (!/^The One/.test(g) || !w.test(g)) wrong.push(`"${q}" should list the road that has it first, and say so: ${g}`);
      }
      // From where the rider is, by a river named with a slip: the Fraser nearest Whistler, its own roads, and the time from the rider.
      const W = [50.1655, -122.931], fr = await F.riverOf("Frazer", W), nord = await F.riverOf("rivière du Nord", [45.5, -73.57]), ott = await F.riverOf("Ottawa", W);
      if (nord || !ott) wrong.push(`a small river far away is a namesake, a big one counts from anywhere: ${JSON.stringify([nord, ott].map((x) => x && [x.name, x.d]))}`);
      if (!fr || fr.name !== "Fraser River" || fr.d > 120) wrong.push(`the Fraser River from Whistler: ${JSON.stringify(fr && [fr.name, fr.p, fr.d])}`);
      else {
        t.you = () => W; const asked0 = []; t.timesTo = async (S0, l) => { asked0.push(S0); return l.map(() => ({ t: 8000, off: 0 })); };
        const at2 = (n, d) => road(n, 0, 0, { rg: 3, g: enc([[fr.p[0], fr.p[1] + d], [fr.p[0] + 0.01, fr.p[1] + d], [fr.p[0] + 0.02, fr.p[1] + d]]) }), was = window.fetch, k2 = `${Math.floor(fr.p[0])}_${Math.floor(fr.p[1])}`;
        window.fetch = (u, ...a) => (/moto-views\/index/.test(String(u)) ? js({ v: 2, built: "2026-12-20T00:00:00Z", cells: { [k2]: 2 } }) : /moto-views\/-?\d/.test(String(u)) ? js({ v: 1, roads: [at2("Away Ridge Road", 0.25), at2("River Ridge Road", 0.02)] }) : was(u, ...a));
        F.fresh(); await F.find(F.read("ridge by the Frazer river from where I am now"), { c: fr.p, name: fr.name, region: true, R: 130, river: fr }); F.show(); await wait(60);
        const got = el().textContent;
        if (!/River Ridge Road/.test(got) || /Away Ridge Road/.test(got) || !/Near\s*Fraser River/.test(got)) wrong.push(`a ride by the Fraser River should list the roads near it, and say so: ${got.slice(0, 300)}`);
        // alex 2027-01-02 picked it: a ride stands out from the other coloured roads and land outlines, with a dark and a white edge.
        const ls = []; window.tfLeaflet.eachLayer((l) => { if (l.options && l.options.tfRide) ls.push(l.options.color); });
        if (!ls.includes("#14213d") || !ls.includes("#fff") || ls.length < 3) wrong.push(`a ride found should be drawn with a dark and a white edge: ${ls.join()}`);
        if (!/from where you are/.test(got) || !asked0.length || asked0.some((p) => p[0] !== W[0])) wrong.push("the riding time should be counted from the rider");
        window.fetch = was; t.you = keep.tyou;
      }
      // "Highest road in BC" reads the squares with the highest roads, not all of the province's (2026-12-22: 2.4 to 2.7 s on the
      // live site, over the 2 s limit), and still names the highest one, however far.
      const bc = {}, hi = {}, got = [], bcAt = F.regionOf("British Columbia", "British Columbia"), mocked = window.fetch;
      for (let a = 51; a < 57; a++) for (let o = -125; o < -120; o++) { bc[`${a}_${o}`] = 1; hi[`${a}_${o}`] = 900 + 40 * (a - 51) * 5 + 40 * (o + 125); }
      window.fetch = (u, ...a) => {
        const k = (String(u).match(/moto-views\/(-?\d+_-?\d+)\.json/) || [])[1];
        if (/moto-views\/index/.test(String(u))) return js({ v: 2, built: "2026-12-20T00:00:00Z", cells: bc, hi });
        if (!k) return mocked(u, ...a);
        got.push(k); if (k === "56_-122") return Promise.resolve(new Response("", { status: 503 }));   // one square that fails doesn't stop the answer
        const [y, x] = k.split("_").map(Number);
        return js({ v: 1, roads: hi[k] ? [road(`High ${hi[k]}`, 0, 0, { ...low, al: 3, su: 1, el: [hi[k] - 300, hi[k]], g: enc([[y + 0.5, x + 0.5], [y + 0.52, x + 0.52], [y + 0.54, x + 0.52]]) })] : [] });
      };
      F.fresh(); await F.find(F.read("highest road in BC"), { name: "British Columbia", ...bcAt }); F.show(); await wait(60);
      const top = (el().querySelector(".mf-ride h4") || {}).textContent;
      if (!/High 2060/.test(top || "")) wrong.push(`"highest road in BC" should list the highest one first: ${top}`);
      if (got.length > 24) wrong.push(`"highest road in BC" read ${got.length} of 30 squares: only those with the highest roads are needed`);
      if (!named) wrong.push("a road from our list goes to the closure check without its name");
      return { wrong, late, note, ms, out, cards, planned: planned.map((o) => ({ n: o.pts.length, loop: o.loop })), dlg: !!document.querySelector("dialog.ask-dlg[open]") };
    } finally {
      window.fetch = keep.fetch; Object.assign(t, { timesTo: keep.timesTo, wayTo: keep.wayTo, checkLoop: keep.checkLoop, planAsk: keep.planAsk, you: keep.tyou });
      if (T) T.you = keep.you;
      F.close();
      const d = document.querySelector("dialog.ask-dlg[open]"); if (d) d.close();
    }
  });
  if (r.err) throw new Error(r.err);
  if (r.wrong.length) throw new Error(`the words of a ride are misread: ${r.wrong.join("; ")}`);
  if (r.late) throw new Error("the rides opened after the Ask window was closed");
  const c = r.cards;
  if (!c.length) throw new Error("a ride described in the search bar listed no road");
  if (c[0].n !== "Test Ridge Road" || c[0].yes !== 3) throw new Error(`the road with everything asked should come first: ${JSON.stringify(c)}`);
  if (c.some((x) => /Unreached/.test(x.n))) throw new Error("a road no motorcycle route reaches is listed");
  // The router's quick table says "no way" to most points over about 100 km of road: a full route is asked before a road is dropped.
  if (!c.some((x) => /Far/.test(x.n))) throw new Error(`a far road that a full route reaches isn't listed: ${JSON.stringify(c)}`);
  // alex 2027-01-01: Bluejoint Lookout Road was offered as a ride while closed to motor vehicles year round.
  if (c.some((x) => /Closed/.test(x.n)) || !/^Motor vehicle closure.*Closed Ridge Road/.test(r.out)) throw new Error(`a closed road must not be offered, only named with its closure first: "${r.out}" ${JSON.stringify(c)}`);
  if (!/not fully checked.*Unchecked Ridge Road/i.test(r.note) || /Test Ridge/.test(r.note)) throw new Error(`a road whose closures couldn't be checked should be named, and only that one: "${r.note}"`);
  if (r.ms > 2000) throw new Error(`the rides took ${Math.round(r.ms)} ms to show (2 s at most)`);
  if (r.dlg || !r.planned.length || r.planned[0].n < 3 || !r.planned[0].loop) throw new Error(`Plan this ride should plan there, along the road and back: ${JSON.stringify(r)}`);
}
