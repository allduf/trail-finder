// Japan avalanche readers check (alex's Japan trip, 2026-12-10). The Japan Avalanche Network redesigned data.nadare.jp
// and the app showed the page's Japanese donation notice as SW Hokkaido's travel advice, with the problem notes and
// summaries blank; Kiroro sat outside the hand-drawn SW Hokkaido outline although its bulletin names it. This reads
// saved pages (scripts/fixtures/jan/, bulletin 11134 of 2026-12-10 and Niseko Avalanche Info No. 115) and checks every
// field against what the page says. Run: node scripts/jan-test.mjs (the "phone" check runs it).
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { parseList, buildJapanAvalanche, JAN_AREAS } from "./japan-avalanche.mjs";
import { parsePost } from "./niseko-avalanche.mjs";
const F = (n) => readFileSync(new URL(`fixtures/jan/${n}`, import.meta.url), "utf8");
let bad = 0;
const ok = (c, msg) => { if (!c) { bad++; console.log("FAIL: " + msg); } };
const JA = /[぀-ヿ一-龯]/;

const top = parseList(F("list-6.html"));
ok(top && top.id === "11134", `newest bulletin id ${top && top.id}`);
ok(top && top.issued === "2026-12-09T22:00:00.000Z", `issued ${top && top.issued} (07:00 Japan time)`);
ok(top && top.alp === 2 && top.tln === 1 && top.btl === 1, `ratings ${top && [top.alp, top.tln, top.btl]} (page: Moderate, Low, Low)`);

// Only the ratings and a link, until 10 p.m. in Japan the day they came out (JAN's rules for apps; alex 2026-12-31: "Ratings
// and link only"). Until then the app showed the bulletin's text and problems, and yesterday's rating for days.
{
  const { mkdtempSync, writeFileSync } = await import("node:fs"), { tmpdir } = await import("node:os"), { join } = await import("node:path");
  const dir = mkdtempSync(join(tmpdir(), "jan-"));
  writeFileSync(join(dir, "list-6.html"), F("list-6.html"));
  const at = async (now) => (await buildJapanAvalanche({ dir, now: Date.parse(now), log: () => {} })).find((a) => a.id === "jan-6");
  const day = await at("2026-12-10T21:59:00+09:00"), f = day.forecast, over = await at("2026-12-10T22:00:00+09:00");
  ok(f && f.validUntil === "2026-12-10T13:00:00.000Z" && f.days.length === 1 && f.days[0].date === "2026-12-10" && [f.days[0].alp, f.days[0].tln, f.days[0].btl].join() === "2,1,1", `the day's rating, until 10 p.m. in Japan: ${f && f.validUntil}`);
  ok(f && !f.problems.length && !f.advice.length && !f.confidence && !Object.keys(f.summaries).length && /avalanche_informations\/11134/.test(f.url), "none of the bulletin's own text or problems, and its link");
  ok(!over.forecast && over.ended === "2026-12-10T13:00:00.000Z", "from 10 p.m. the rating isn't kept, only when it ended");
}

// Kiroro (and the Yoichi peaks) and Niseko inside SW Hokkaido; Sapporo outside every area.
const inRing = (lat, lon, pts) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [yi, xi] = pts[i], [yj, xj] = pts[j]; if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c; } return c; };
const sw = JAN_AREAS.find((a) => a[0] === 6)[2];
for (const [n, la, lo] of [["Kiroro", 43.08, 140.985], ["Mt Yoichi", 43.08, 141.02], ["Niseko Annupuri", 42.86, 140.66], ["Rusutsu", 42.75, 140.89]]) ok(inRing(la, lo, sw), `${n} inside SW Hokkaido`);
// Each area's name matches JAN's own list text, or the build drops its bulletin (code review of the ring fix, 2026-12-16:
// renaming area 7 "Central Hokkaido: Mt. Tokachi" would have left Tokachidake with no rating). list-7 saved 2026-12-16.
{
  const norm = (x) => String(x || "").toLowerCase().replace(/\(japan\)|[^a-z]/g, "");
  for (const [aid, file] of [[6, "list-6.html"], [7, "list-7.html"]]) {
    const row = parseList(F(file)), a = JAN_AREAS.find((x) => x[0] === aid);
    ok(row && norm(row.area) === norm(a[1]), `area ${aid} name "${a[1]}" matches JAN's list "${row && row.area}"`);
  }
}
// JAN's own area maps (2026-12-31): Central Hokkaido runs from Furano and Tokachidake to Asahidake and Kurodake. The app had
// said "no bulletin" at Furano resort and Asahidake, two of alex's stops. Hakuba's villages lie just outside its area.
const ch = JAN_AREAS.find((a) => a[0] === 7)[2];
for (const [n, la, lo] of [["Tokachidake", 43.418, 142.686], ["Sandan-yama", 43.39, 142.63], ["Kamihoro", 43.43, 142.68], ["Asahidake", 43.66, 142.85], ["Kurodake", 43.70, 142.92], ["Furano resort", 43.333, 142.33]]) ok(inRing(la, lo, ch), `${n} inside Central Hokkaido`);
for (const [n, la, lo, a] of [["Happo ridge", 36.694, 137.785, 2], ["Tenguhara", 36.7815, 137.8014, 2], ["Murodo", 36.577, 137.595, 1], ["Mt Myoko", 36.8913, 138.1134, 3], ["Tanigawa-dake", 36.837, 138.930, 4]]) ok(inRing(la, lo, JAN_AREAS.find((x) => x[0] === a)[2]), `${n} inside its area`);
for (const [n, la, lo] of [["Hakuba station", 36.698, 137.862]]) ok(!JAN_AREAS.some((a) => inRing(la, lo, a[2])), `${n} outside every area`);
// The treeline heights JAN gives for each area (they were our guesses: Hakuba's alpine started at 2,100 m).
{
  const w = {}; try { new Function("window", readFileSync(new URL("../ski-terrain.js", import.meta.url), "utf8"))(w); } catch {}
  const T = w.tfTerrain, want = { 1: [2000, 2200], 2: [1900, 2200], 3: [1900, 2200], 4: [1500, 1800], 6: [900, 1200], 7: [1300, 1500] };
  for (const [id, name] of JAN_AREAS) { const b = T && T.bandsFor(name); ok(b && b.lo === want[id][0] && b.hi === want[id][1], `${name} treeline ${b && `${b.lo}-${b.hi}`} (JAN: ${want[id].join("-")})`); }
}
for (const [n, la, lo] of [["Sapporo", 43.06, 141.35], ["Sapporo Kokusai", 43.075, 141.095], ["Asarigawa", 43.15, 141.07], ["Otaru Tenguyama", 43.185, 140.98]]) ok(!JAN_AREAS.some((a) => inRing(la, lo, a[2])), `${n} outside every area (the bulletin doesn't name it)`);

const n = parsePost(JSON.parse(F("niseko-115.json"))[0], Date.parse("2026-03-31T12:00:00Z"));
ok(n && n.no === "115" && /^Mountain base: \+2°C/.test(n.text) && !JA.test(n.text), `Niseko report ${n && n.no}`);
ok(parsePost(JSON.parse(F("niseko-115.json"))[0], Date.parse("2026-12-10T12:00:00Z")) === null, "last season's Niseko report dropped");
ok(parsePost({ ...JSON.parse(F("niseko-115.json"))[0], title: { rendered: "Season start notice" } }, Date.parse("2026-03-31T12:00:00Z")) === null, "a Niseko post that isn't a numbered report is not shown");

// English for Japanese-only lift and hut names (scripts/build-japan.mjs, 2026-12-12): only names made of numbers and
// known words; a place name in kanji stays Japanese.
{
  const { enGloss } = await import("./build-japan.mjs");
  const want = { "第1ペアリフト": "Pair lift No. 1", "第２リフト": "Lift No. 2", "第一リフト": "Lift No. 1", "避難小屋": "Emergency hut", "白鳥ヒュッテ": "", "神居尻山　避難小屋": "", "Kamui Gondola": "" };
  // A campsite's Japanese-only name in letters (alex 2026-12-30, Niseko in airplane mode): the letters of its reading.
  const { hepburn, glossed } = await import("./ja-romaji.mjs");
  for (const [ja, words] of Object.entries({ グランドホテル: "グランド ホテル", フィンランドの森: "フィンランド", アヒル: "", スパイス: "", アクアランド茅野: "ランド", グリーンパーク吉峰: "グリーン パーク", ニセコリバーサイドヒルキャンプ場: "ニセコ リバーサイド ヒル キャンプ場" }))
    ok(glossed(ja).map((h) => h.w).join(" ") === words, `words in ${ja}: "${glossed(ja).map((h) => h.w).join(" ")}" (want "${words}")`);
  for (const [kana, en] of Object.entries({ カッコウ: "kakkō", タマガワ: "tamagawa", キョウゴク: "kyōgoku", シュンコウダイ: "shunkōdai", マッチャ: "matcha", ニセコ: "niseko", ビュー: "byū", ファーム: "fāmu", ジョウザンケイ: "jōzankei", コンブ: "konbu", あったま: "attama", ウェスト: "wesuto" }))
    ok(hepburn(kana) === en, `reading ${kana} -> "${hepburn(kana)}" (want "${en}")`);
  for (const [ja, en] of Object.entries(want)) ok(enGloss(ja) === en, `name ${ja} -> "${enGloss(ja)}" (want "${en}")`);
}

// Emergency number by place (2026-12-10: the app said "call 911" in Japan): risk.js tfSOS, read without a page.
{
  const w = {}, stub = { addEventListener() {}, createElement: () => ({}), head: { appendChild() {} }, body: { appendChild() {} }, querySelector: () => null };
  try { new Function("window", "document", "localStorage", "addEventListener", readFileSync(new URL("../risk.js", import.meta.url), "utf8"))(w, stub, { getItem: () => null, setItem() {} }, () => {}); } catch {}
  const jp = w.tfSOS && w.tfSOS(42.86, 140.70), ca = w.tfSOS && w.tfSOS(50.12, -122.95);
  ok(jp && jp.jp && jp.tel === "110" && /119/.test(jp.call) && !/911/.test(jp.call), `Niseko emergency: ${jp && jp.call}`);
  ok(ca && !ca.jp && ca.tel === "911", `Whistler emergency: ${ca && ca.call}`);
}

// Weather in Japan (2026-12-10, alex's trip): the cross-check asks JMA's model there instead of Environment Canada's
// global one, still three models; Canada stays GEM, ECMWF, GFS. wxcheck.js read without a page.
{
  const w = {}, stub = { createElement: () => ({}), head: { appendChild() {} }, documentElement: { appendChild() {} } };
  try { new Function("window", "document", readFileSync(new URL("../wxcheck.js", import.meta.url), "utf8"))(w, stub); } catch {}
  const X = w.tfWx, m = (la, lo) => X && X.withModels && new URL(X.withModels(`https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}&daily=snowfall_sum`)).searchParams.get("models");
  ok(m(42.86, 140.70) === "jma_seamless,ecmwf_ifs025,gfs_seamless", `Niseko weather models: ${m(42.86, 140.70)}`);
  ok(m(50.12, -122.95) === "gem_seamless,ecmwf_ifs025,gfs_seamless", `Whistler weather models: ${m(50.12, -122.95)}`);
  ok(m("42.86,50.12", "140.70,-122.95") === "gem_seamless,ecmwf_ifs025,gfs_seamless", "a call with a place outside Japan keeps GEM");
  const j = { utc_offset_seconds: 32400, daily: { time: ["2026-12-11"], snowfall_sum_jma_seamless: [12], snowfall_sum_ecmwf_ifs025: [4], snowfall_sum_gfs_seamless: [30] } };
  const b = X && X.blendOne(j);
  ok(b && b.daily.snowfall_sum[0] === 12 && b.check.models[0] === "Japan Meteorological Agency (JMA)" && b.check.models.length === 3, `Niseko blend: ${b && JSON.stringify([b.daily.snowfall_sum, b.check.models])}`);
}

// JMA's warnings by town (japan-snow.js tfJmaParse, Fable review 2026-12-10): JMA's Shiribeshi file of 2026-12-11 04:06
// (snow accretion advisory, code 26, in Kutchan and Niseko), a lifted one, a continuing one, a downgrade, a town the
// file doesn't name, and an empty file.
{
  const w = {};
  try { new Function("window", "document", readFileSync(new URL("../japan-snow.js", import.meta.url), "utf8"))(w, {}); } catch {}
  const P = w.tfJmaParse, list = JSON.parse(F("../jma/warning-016000.json"));
  const r = P && P(list);
  ok(r && r.towns["0140000"].join() === "26" && r.towns["0139500"].join() === "26", `Kutchan/Niseko snow accretion: ${r && JSON.stringify([r.towns["0140000"], r.towns["0139500"]])}`);
  ok(r && r.towns["0139700"] && r.towns["0140900"].join() === "26", `Akaigawa (Kiroro) snow accretion too: ${r && JSON.stringify(r.towns["0140900"])}`);
  ok(r && !("0122900" in r.towns), "a town the file doesn't name has no entry");
  ok(r && r.latest === "2026-12-11T04:06:00+09:00", `latest report ${r && r.latest}`);
  const mk = (st, code = "22") => [{ reportDatetime: "2026-12-11T05:00:00+09:00", warning: { class20Items: [{ areaCode: "2048500", kinds: [{ code, status: st }] }] } }];
  ok(P && P(mk("発表")).towns["2048500"].join() === "22", "issued avalanche advisory counts");
  ok(P && P(mk("継続")).towns["2048500"].join() === "22", "continuing counts");
  ok(P && !P(mk("解除")).towns["2048500"].length, "lifted doesn't count");
  ok(P && P(mk("警報から注意報", "12")).towns["2048500"].join() === "12", "a downgrade still counts");
  ok(P && Array.isArray(P([{ reportDatetime: "x", warning: { class20Items: [{ areaCode: "2048500", kinds: [{ status: "発表警報・注意報はなし" }] }] } }]).towns["2048500"]) , "a town the file names with none: an empty list (\"no JMA warning or advisory listed\")");
  // A newer report lifting a code an older one issued (code review 2026-12-10): lifted.
  const two = [{ reportDatetime: "2026-12-11T05:00:00+09:00", warning: { class20Items: [{ areaCode: "0140000", kinds: [{ code: "12", status: "解除" }] }] } },
    { reportDatetime: "2026-12-09T05:00:00+09:00", warning: { class20Items: [{ areaCode: "0140000", kinds: [{ code: "12", status: "発表" }] }] } }];
  ok(P && !P(two).towns["0140000"].length, "a newer report's lift wins over an older issue");
  let threw = false; try { P([]); } catch { threw = true; }
  ok(threw, "an empty file is refused (the saved copy stays)");
}

// Native 3D: a pin whose picture holds its name (a Japan resort chip) doesn't draw the name under it too (Japan report N2,
// 2026-12-16), on iPhone and Android alike.
{
  const R = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
  ok(/if \(pic && lk\.label && name && lk\.label\.toLowerCase\(\)\.includes\(name\.toLowerCase\(\)/.test(R("native-pins.js")), "page sends no name for a chip whose words are its name (a snow chip's reading isn't)");
  ok(/\[13: NSExpression\(format: "mgl_coalesce\(\{tl, n\}\)"\)\]/.test(R("ios-app/plugins/TrailMap/ios/Sources/TrailMap/NativePins.swift")), "iPhone draws tl first");
  ok(/stop\(13, coalesce\(get\("tl"\), get\("n"\)\)\)/.test(R("android-app/plugins/TrailMap/android/src/main/java/com/allduf/trailmap/NativePins.java")), "Android draws tl first");
}

// Offline in native 3D: a Japan area over sharpened-only squares saves the sharpened Winter photos at any detail (Japan
// report N6, 2026-12-16: most Japan squares were grey with no signal below full detail); a copy already made never changes
// (the phone would delete it, with no signal too: Fable review), and with no list nothing is sent.
{
  const list = JSON.parse(readFileSync(new URL("../data/sharp-r2.json", import.meta.url), "utf8"));
  const mk = (fetchOk) => {
    const store = {}, ls = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
    const w = { Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => true, registerPlugin: () => ({ offline: () => Promise.resolve({}), addListener: () => {} }) }, addEventListener: () => {} };
    const f = () => (fetchOk ? Promise.resolve({ ok: true, json: () => Promise.resolve(list) }) : Promise.reject(new Error("no signal")));
    try { new Function("window", "document", "setTimeout", "clearTimeout", "navigator", "fetch", "localStorage", readFileSync(new URL("../native-offline.js", import.meta.url), "utf8"))(w, {}, () => 0, () => {}, { onLine: true }, f, ls); } catch {}
    return { O: w.tfOfflineSharp, store };
  };
  const { O } = mk(true), set = new Set(list.map(([x, y]) => x + "/" + y));
  ok(O && O.onR2(set, [36.68, 137.80, 36.72, 137.86]), "Hakuba area saves the sharpened photos");
  ok(O && O.onR2(set, [42.82, 140.62, 42.88, 140.72]), "Niseko area saves the sharpened photos");
  ok(O && !O.onR2(set, [41.0, 144.5, 41.05, 144.6]), "an area with no sharpened square doesn't");
  ok(O && !O.onR2(set, [35.5, 136.5, 38.5, 140.5]), "an area over more than 40 sharpened squares doesn't (keeps copies small)");
  ok(O && !O.onR2(set, [50.0, -123.2, 50.1, -123.0]), "Canada keeps its rule");
  const ski = () => true, hakuba = { id: "h", at: 1, box: [36.68, 137.80, 36.72, 137.86] };
  if (O) {
    const k1 = await O.choices([hakuba], ski);
    ok(k1 && k1.a.h.v === false, "a copy saved before this keeps sharp off (never deleted and made again)");
    const late = { id: "n", at: Date.now() + 1000, box: [42.82, 140.62, 42.88, 140.72] };
    const k2 = await O.choices([hakuba, late], ski);
    ok(k2 && k2.a.n.v === true && k2.a.h.v === false, "an area saved after it gets the sharpened photos");
    const off = mk(false).O, k3 = off && (await off.choices([hakuba], ski)), k4 = off && (await off.choices([hakuba, { ...late }], ski));
    ok(k3 && k4 === null, "no list: nothing sent for a new area");
  }
}

// Native 3D snow stations show their depth (Japan report N5, 2026-12-16: the name only).
ok(/if \(circ && o\.label && String\(o\.label\) !== name\) name = `\$\{name\} · \$\{String\(o\.label\)\}`/.test(readFileSync(new URL("../native-pins.js", import.meta.url), "utf8")), "native 3D snow station name carries its depth");

// Camper stops mapped twice (point + building) show once; an id isn't a name (Japan report E9, E10, 2026-12-16).
{
  const { campDedupe, idLikeName } = await import("./build-japan.mjs");
  const a = { c: "m", n: "Michi-no-eki Rusutsu", lat: 42.74, lon: 140.9, t: {} }, b = { c: "m", n: "Michi-no-eki Rusutsu", lat: 42.741, lon: 140.901, t: { opening_hours: "9-17" } };
  const far = { c: "m", n: "Michi-no-eki Rusutsu", lat: 42.8, lon: 140.9, t: {} }, gas = { c: "f", n: "Michi-no-eki Rusutsu", lat: 42.74, lon: 140.9, t: {} };
  const r = typeof campDedupe === "function" ? campDedupe([a, b, far, gas]) : [];
  ok(r.length === 3 && r[0].t.opening_hours === "9-17" && r[0].lat === 42.74, `twice-mapped stop once, with the fuller facts: ${JSON.stringify(r.map((x) => x.lat))}`);
  ok(typeof idLikeName === "function" && idLikeName("michinoeki230rusutsu") && !idLikeName("Rusutsu") && !idLikeName("Route 230"), "an id isn't a name");
}

// Hokkaido Wilds huts, Ski sheet and lift status (Japan report E2, E6, E7, E8, E12, 2026-12-16).
{
  const R = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
  const hw = JSON.parse(R("data/ski-japan-hw/hw.json")).huts;
  const bad = hw.filter((h) => h.tags["hw:about"] && !/^[A-Z0-9"“‘'(\[]/.test(h.tags["hw:about"]));
  ok(!bad.length, `hut notes start at a whole sentence: ${bad.map((h) => h.name).join(", ")}`);
  const closed = hw.filter((h) => h.tags["hw:closed"]).map((h) => h.name);
  ok(closed.includes("Hütte Muine (closed)") && closed.includes("Haruka-yama Ginreiso Hut (closed)"), `closed huts marked, and named so wherever listed: ${closed.join(", ")}`);
  ok(!hw.some((h) => /^\(CLOSED\)|\(closed\).*\(closed\)/i.test(h.name)), "one (closed), at the end of the name");
  ok(/const noStay = [^\n]*h\.tags\["hw:closed"\]/.test(R("cabin-trip.js")) && /if \(noStay\(h\)\) return;/.test(R("cabin-trip.js")), "closed hut offers no cabin trip");
  ok(/r\.src === "hw" \? HW_HUT/.test(R("winter.js")), "Hokkaido Wilds huts not called staffed or bookable");
  ok(/let nearKey = null;/.test(R("slackcountry.js")) && /nearKey = nr\.map/.test(R("slackcountry.js")), "slackcountry button follows the map (no Cypress in Japan)");
  ok(/c\.how !== "map"[^\n]*\n[^\n]*\n\s*if \(kmTo\(c\.from, \[m\.lat, m\.lng\]\) > 25\) fill\(sp, true\)/.test(R("today.js")), "Skiing today reads again after a long move");
  // The feed says TODAY_CLOSED for every lift outside its hours, with the time of the resort's last change days before:
  // never a day beside it (2026-12-22, 2 a.m. in Japan: Hanazono's gondola "Closed (status set Dec 12)").
  ok(/TODAY_CLOSED: "Closed"[,}\s]/.test(R("jp-resorts.js")) && !/status set|Closed today"/.test(R("jp-resorts.js").replace(/\/\/.*$/gm, "")), "a lift closed for the night never reads as closed since an earlier day");
  // 2026-12-23, 9:40 a.m. in Japan: Kiroro's nine lifts read "Closed", and "Running" 30 s later. The feed gives the first
  // reader of an address its old copy. Here a stand-in feed that does the same: the card's reading must be the new one.
  // The same morning a Happo lift on hold (OPERATION_TEMPORARILY_SUSPENDED) read "Status not given".
  {
    const src = R("jp-resorts.js"), from = src.indexOf("  const YK ="), to = src.indexOf("  // Japan time, like the lift hours");
    const kept = new Map(), clock = { now: Date.parse("2026-12-22T17:00:00Z") };
    const feed = (url) => { const was = kept.get(url), now = clock.now < Date.parse("2026-12-23T00:00:00Z") ? "TODAY_CLOSED" : "OPERATING"; kept.set(url, now);
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ results: [{ id: 1, name: "Gondola", status: was || now }] }) }); };
    class D extends Date { static now() { return clock.now; } }
    const { liftsOf, WORD } = new Function("fetch", "localStorage", "Date", src.slice(from, to) + "\n return { liftsOf, WORD };")(feed, { getItem: () => null, setItem() {} }, D);
    await liftsOf(392);                                       // someone looks at 2 a.m. in Japan
    clock.now = Date.parse("2026-12-23T00:40:00Z");           // 9:40 a.m., the lifts are running
    const v = await liftsOf(392);
    ok(v.lifts[0].s === "OPERATING", `the lift card reads the feed's new copy, not the night's: ${v.lifts[0].s}`);
    ok(!!WORD.OPERATION_TEMPORARILY_SUSPENDED, "a lift on hold has its word");
  }
  // Second look 2027-01-01 (Z14): Akakura Kanko gives no hours, or one: its lifts read "Running" before dawn.
  {
    const src = R("jp-resorts.js"), from = src.indexOf("  const YK ="), to = src.indexOf("  // ---------- the resort's card");
    const word = new Function("fetch", "localStorage", "esc", "window", src.slice(from, to) + "\n return word;")(() => {}, {}, String, {});
    const at = (h) => Date.parse(`2027-01-16T${h}:00+09:00`), w = (from, to, h) => word({ s: "OPERATING", from, to }, at(h));
    ok(["", "16:30"].every((to) => ["", "8:30"].every((fr) => w(fr, to, "03:00") === (fr || to ? "Outside its hours" : "Status not given") && w(fr, to, "23:45") === w(fr, to, "03:00") && w(fr, to, "10:00") === w("8:30", "16:30", "10:00") && w(fr, to, "10:00") !== "Outside its hours")), "a lift with one hour or none given never runs at night");
  }
  // Japan check of 2026-12-31, on the live feeds: Hanazono's slowed lifts said "Status not given", Goryu's night lift
  // "Closed :00-:00", Niseko Village's gondola its own name again as a note, Kashimayari's hours twice.
  {
    const src = R("jp-resorts.js"), from = src.indexOf("  const YK ="), to = src.indexOf("  // ---------- the resort's card");
    const rows = [{ id: 1, name: "Hanazono Lift 1", status: "OPERATION_SLOWED", start_time: "９:00", end_time: "16:00", comment: "" }, { id: 2, name: "Night Pair", status: "TODAY_CLOSED", start_time: ":00", end_time: ":00", comment: "" },
      { id: 3, name: "Niseko Gondola", status: "TODAY_CLOSED", start_time: "8:30", end_time: "16:00", comment: " niseko gondola " }, { id: 4, name: "2nd Pair Lift", status: "SUSPENDED", start_time: "8:30", end_time: "16:00", comment: "[Weekdays] 8:30~16:00" }]
      .map((x) => ({ ...x, updateDate: new Date().toISOString() }));
    const { liftsOf, liftsHtml } = new Function("fetch", "localStorage", "esc", "window", src.slice(from, to) + "\n return { liftsOf, liftsHtml };")(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ results: rows }) }), { getItem: () => null, setItem() {} }, (x) => String(x), {});
    const h = liftsHtml(await liftsOf(379)), li = h.split("<li>").slice(1);
    ok(!/Status not given/.test(h) && /9:00-16:00/.test(li[0]), `a slowed lift has its word, wide digits read: ${li[0]}`);
    ok(!/Status not given|Running/.test(liftsHtml({ at: Date.now(), lifts: [{ n: "L", s: "OPERATION_SLOWED", from: "0:00", to: "0:01", c: "", u: rows[0].updateDate }] })) || new Date(Date.now() + 9 * 36e5).getUTCHours() === 0, "a slowed lift isn't running outside its hours either");
    ok(!/:00-:00/.test(h), `no hours when the resort left them blank: ${li[1]}`);
    ok(!/jr-c/.test(li[2]), `a lift's name isn't repeated as its note: ${li[2]}`);
    ok((li[3].match(/16:00/g) || []).length === 1, `hours once: ${li[3]}`);
    // Each card says to check the resort's website: the ones on alex's way have it, and every live feed finds its resort.
    const LR = JSON.parse(R("data/jp-resorts.json")), rs = Array.isArray(LR) ? LR : LR.resorts;
    const fix = src.slice(src.indexOf("  const FIX = {"), src.indexOf("  // One OpenStreetMap area, several"));
    for (const ja of ["富良野スキー場", "栂池高原", "白馬五竜", "小樽天狗山スキー場", "大雪山層雲峡黒岳スキー場"]) { ok(rs.some((r) => r[1] === ja), `${ja} is on the map`); if (ja !== "富良野スキー場") ok(new RegExp(`"${ja}": \\{ page: "https:`).test(fix), `${ja} has its website`); }
    ok(/"Furano ski resort": \{ name: "Furano Ski Resort", page: "https:/.test(fix), "Furano has its website");
    const LIVE = new Function(/const LIVE = [\s\S]*?\]\];/.exec(src)[0] + " return LIVE;")(), idOf = (n) => { const r = rs.find((x) => x[0] === n), hit = r && LIVE.find(([re]) => re.test(r[0]) || re.test(r[1])); return hit ? hit[1] : 0; };
    ok([["Hakuba Norikura Onsen Ski Resort", 226], ["Hakuba Sanosaka Snow Resort", 231], ["Kashimayari Snow Resort", 232], ["Blue Resort Norikura", 0]].every(([n, id]) => idOf(n) === id), "Norikura (Hakuba's, not the one near Matsumoto), Sanosaka and Kashimayari read their own lift status");
    ok(/shown\.has\("club"\) && !document\.body\.classList\.contains\("tf-in-jp"\)/.test(R("winter.js")), "the Key names no Canadian snowmobile clubs in Japan");
  }
  ok(/tf-in-jp #sbCard \{ display: none/.test(R("jp-radar.js")), "Canada's snowmobile clubs are not listed in Japan");
}

// The second look before alex's trip (2027-01-01).
{
  const R = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8"), w = {};
  // Z1: the plan left with someone in Canada said only "call 110", which works only inside Japan. Every sport's plan and the calendar alarm.
  ok(/110 only works inside Japan\. From Canada.*1-800-387-3124 or 613-996-8885/.test(R("risk.js")), "risk.js: who to call from Canada");
  for (const t of ["bike", "hike", "moto", "hunting", "fishing", "cabin"]) ok(/call 110 \(police[^\n]*window\.tfSOSFar/.test(R(`${t}-trip.js`)), `${t}-trip.js: the plan names the number from Canada too`);
  ok(/\$\{far \? "The plan has who to call"/.test(R("trip-core.js")), "the calendar alarm doesn't say to call 110 from Canada");
  // Z3: each tour named under an area's gates is one of Hokkaido Wilds', and the area has the rule its card leads with.
  const hw = new Set(JSON.parse(R("data/ski-japan-hw/hw.json")).routes.map((r) => r.id)), SA = JSON.parse(R("data/ski-areas.json")).areas.filter((a) => a.tours);
  ok(SA.length === 3 && SA.every((a) => a.gate && a.tours.every((x) => hw.has(x))), "gate rules: " + SA.map((a) => a.id).join(", "));
  // Z6: Japan's bulletins (6, 7 and 8 a.m. there) are read within minutes.
  ok(/21:08 22:08[^"]*23:05/.test(R(".github/workflows/avalanche-data.yml")), "Japan's morning bulletins are read just after they come out");
  // Z16: one roadside station under its English and its Japanese name, 38 times in the trip's squares.
  const src = R("scripts/build-japan.mjs"), i = src.indexOf("function campDedupe") < 0 ? src.indexOf("const campDedupe") : src.indexOf("function campDedupe");
  ok(i > 0 && /"m\|"/.test(src.slice(i, i + 3000)), "two roadside stations side by side are one");
}

// Native 3D and search in Japan (Japan report pass 2, 2026-12-16, read in code; these lines fail if the fix is undone).
{
  const R = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
  // N1: resort chips the flat map hides (jr-crowd) became dark squares stacked on the shown ones in native 3D.
  ok(/querySelector\("\.sc-crowd, \.jr-crowd"\)/.test(R("native-pins.js")), "native 3D skips hidden resort chips");
  // N3: native 3D's avalanche card sends only #avMore > p.av-native: the issue date was left out.
  const W = R("winter.js");
  ok(!/const janNote = [^\n]*av-native/.test(W), "JAN note not sent twice (native's slope card has it as a row)");
  ok(/<p class="sk-note av-native av-issued" data-issued>\$\{[^}]*f\.issued/.test(W) && /p\.av-issued/.test(R("native-avalanche.js")), "issue date goes to native 3D");
  // N4: pins over all the ground a tilted 3D map shows (tfSeen), not just the flat map's box.
  for (const f of ["camper.js", "japan-snow.js", "jp-resorts.js"]) ok(/window\.tfSeen \? window\.tfSeen\(0\.2\)/.test(R(f)), `${f} pins use tfSeen`);
  // N7: search ranks the map's own country first (Japan while the map is in Japan).
  ok(/\.sort\(\(x, y\) => \(home\(y\) - home\(x\)\)/.test(R("place-search.js")) && /mapJp \? inJp\(x\.lat, x\.lon\)/.test(R("place-search.js")), "search: Japan first in Japan");
}

// Snow depth file (Japan report E1, 2026-12-16): snow is only in JMA's on-the-hour AMeDAS file, so the layer was empty
// 50 minutes of every hour when it read the newest 10-minute one.
{
  const w = {};
  try { new Function("window", "document", readFileSync(new URL("../japan-snow.js", import.meta.url), "utf8"))(w, {}); } catch {}
  const S = w.tfJpSnowFile;
  ok(S && S("2026-12-16T05:10:00+09:00").name === "20261216050000", `10 past -> on-the-hour file: ${S && JSON.stringify(S("2026-12-16T05:10:00+09:00"))}`);
  ok(S && S("2026-12-16T05:00:00+09:00").name === "20261216050000", "on the hour stays");
  ok(S && S("2026-12-17T00:50:00+09:00").name === "20261217000000" && S("2026-12-17T00:50:00+09:00").at === "2026-12-16T15:00:00.000Z", "Japan midnight, time shown is the file's");
  ok(S && S("") === null, "no time, no file");
}

// Volcano level on hut and tour cards (Japan report E4, 2026-12-16: Tokachidake's Level 2 showed on the spot and avalanche
// cards only, not on the huts and tours beside the crater; seen working in a browser on Kamihorokamettoku Refuge Hut).
{
  const W = readFileSync(new URL("../winter.js", import.meta.url), "utf8"), J = readFileSync(new URL("../japan-snow.js", import.meta.url), "utf8");
  ok(/volcano: volcNear/.test(J), "tfJpAlerts.volcano exists");
  ok(/\$\{closeLead\(r\)\}\s*\$\{jpVolc\(pt\[0\], pt\[1\]\)\}/.test(W), "route card leads with the volcano level");
  ok(/\$\{isRoute \? "" : jpVolc\(pt\[0\], pt\[1\]\)\}/.test(W), "hut card shows it once (not twice on a route)");
  ok(/querySelectorAll\("\[data-jp-volc\]"\)/.test(W), "cards refill when JMA answers");
}

// Each Japan ski spot card names a bulletin only where a JAN ring paints one (Japan report E5, 2026-12-16: Kiroro's card said
// "no bulletin" while its avalanche card showed SW Hokkaido's; Asahidake's named Central Hokkaido, which is Mt. Tokachi only).
{
  const SA = JSON.parse(readFileSync(new URL("../data/ski-areas.json", import.meta.url), "utf8"));
  for (const a of SA.areas.filter((x) => /^jp-/.test(x.id))) {
    const inside = JAN_AREAS.some((r) => inRing(a.lat, a.lon, r[2]));
    ok(inside === (a.forecast === "jan" || a.forecast === "niseko"), `${a.id}: card says ${a.forecast}, ${inside ? "inside" : "outside"} a JAN area`);
  }
  // The Ski sheet's fine print names JAN in Japan, not Avalanche Canada (Japan report E3).
  ok(/fineJp = `[^`]*Japan Avalanche Network/.test(readFileSync(new URL("../winter.js", import.meta.url), "utf8")), "fine print names JAN in Japan");
}

// JMA's town of a camper stop (japan-snow.js tfJpInShape + data/jma-towns.json; Japan report B7, 2026-12-15: warnings
// for the places on the drive, not only the ski towns). Kutchan's and Niseko's boxes overlap; JMA's own outlines
// (fixtures of 2026-12-15) settle Hirafu (Kutchan) and Niseko village (Niseko).
{
  const w = {};
  try { new Function("window", "document", readFileSync(new URL("../japan-snow.js", import.meta.url), "utf8"))(w, {}); } catch {}
  const T = JSON.parse(readFileSync(new URL("../data/jma-towns.json", import.meta.url), "utf8")).towns;
  ok(Object.keys(T).length > 1500, `JMA towns: ${Object.keys(T).length}`);
  ok(T["0140000"] && T["0140000"][0] === "016000" && T["0140000"][1] === "Kutchan Town", `Kutchan: ${JSON.stringify(T["0140000"])}`);
  ok(T["2048500"] && T["2048500"][0] === "200000", `Hakuba's office: ${JSON.stringify(T["2048500"])}`);
  const inBox = (la, lo) => Object.keys(T).filter((k) => la >= T[k][2] && la <= T[k][4] && lo >= T[k][3] && lo <= T[k][5]);
  ok(inBox(42.86, 140.69).includes("0140000") && inBox(42.86, 140.69).includes("0139500"), "Hirafu sits in both Kutchan's and Niseko's boxes");
  const S = w.tfJpInShape, g = (c) => JSON.parse(F(`../jma/class20-${c}.json`)).features[0].geometry;
  ok(S && S(g("0140000"), 140.69, 42.86) && !S(g("0139500"), 140.69, 42.86), "Hirafu is in Kutchan's outline, not Niseko's");
  ok(S && S(g("0139500"), 140.6875, 42.805) && !S(g("0140000"), 140.6875, 42.805), "Niseko village is in Niseko's outline");
}

// Layers in Japan (Japan report E12, alex's pick 2026-12-16 "Hide them, add Japan radar"): Environment Canada's radar and
// smoke and BC's snowmobile clubs and closures showed nothing in Japan; there, Skiing shows JMA's radar instead.
{
  const R = (f) => { try { return readFileSync(new URL("../" + f, import.meta.url), "utf8"); } catch { return ""; } };
  const J = R("jp-radar.js");
  for (const sel of ["#radarBtn", "#smokeBtn", '[data-k="club"]', '[data-k="sledzone"]']) ok(J.includes(sel) && /body\.tf-in-jp/.test(J), `hidden in Japan: ${sel}`);
  ok(J.includes("jmatile/data/nowc/") && J.includes("/surf/hrpns/{z}/{x}/{y}.png"), "Japan radar reads JMA's nowcast pictures");
  ok(/const inJapan = \(ll\) => ll\.lat > 24/.test(J) && /isSki\(\) && inJapan\(map\.getCenter\(\)\)/.test(J), "only in Skiing, only while the map is in Japan");
  ok(/jpR\.inJapan\(\)\) return jpR\.nativeData\(\) \|\| "\{\}"/.test(R("radar.js")), "native 3D shows Japan's radar in Japan");
  // JMA has pictures at zooms 4, 6, 8 and 10 only (odd ones come back empty): every map asks for an even one (Fable review).
  const lv = (J.match(/const levelOf = (\(z\) => \{[^\n]*\});/) || [])[1], levelOf = lv ? new Function(`return ${lv}`)() : null;
  ok(levelOf && [3, 4, 5, 6, 7, 8, 9, 10, 11, 14].map(levelOf).join() === "4,4,4,6,6,8,8,10,10,10", "even zoom levels only");
  ok(/_clampZoom\(z\) \{ return levelOf\(z\); \}/.test(J) && /minzoom: lv, maxzoom: lv/.test(J) && /maxzoom: nativeLv/.test(J), "flat, web 3D and native ask for the even level");
  // Environment Canada's radar and smoke go quiet in Japan (their switches are hidden there, so nobody could turn them off).
  for (const f of ["radar.js", "smoke.js"]) ok(/const away = \(\) =>/.test(R(f)) && /addEventListener\("tf:jp"/.test(R(f)) && /if \(!on \|\| away\(\)\) return;/.test(R(f)), `${f} quiet in Japan`);
  ok(/ski: \[[^\]]*"jp-radar"/.test(R("winter.js")) && R("sw.js").includes('"jp-radar.js?v=__V__"'), "loads with Skiing, saved for offline");
}

// Offline maps: Delete on a saved area while another area is saving (alex 2026-12-18, saving Niseko: "I try to click
// delete on the one already downloaded and it does nothing"). It did nothing silently; now it says why, on that area.
{
  const O = readFileSync(new URL("../offline.js", import.meta.url), "utf8");
  ok(/else if \(busy\) delNote\(b\);/.test(O) && /function delNote\(b\)[\s\S]{0,500}off-delnote[\s\S]{0,400}Stop the save above first/.test(O), "Delete during a save says why");
  ok(!/else if \(!busy && confirm\(/.test(O), "Delete no longer ignored silently during a save");
  // Every save, the home area's Wi-Fi one too, shows above with its own Stop: the note is true for each (review 2026-12-19:
  // stopping a save from Delete cut short saves started by hand).
  ok(!/busy\.home\) \{ busy\.stop = true; for/.test(O.slice(O.indexOf("[data-list]\").addEventListener"), O.indexOf("[data-list]\").addEventListener") + 3000)), "Delete never stops a save by itself");
  ok(/if \(!synced && !saving && list\.children\.length\) later\(0\)/.test(readFileSync(new URL("../native-offline.js", import.meta.url), "utf8")), "No early phone-copy sync while a save runs");
  ok(/if \(!saving \|\| d\.name === saving\) \{ saving = null;/.test(readFileSync(new URL("../native-offline.js", import.meta.url), "utf8")), "Only the end of that same save lets the phone copy sync");
  // Opened with no signal at a saved Skiing area, the map stayed on Map instead of Winter (alex 2026-12-18, Niseko:
  // "It did not open in winter mode").
  const go = (O.match(/function goOffline\(atStart\) \{[\s\S]*?\n  \}/) || [""])[0];
  ok(/sel\.value === "winter" && styleOk\("winter"\)\) return;/.test(go) && go.indexOf('styleOk("winter")') < go.indexOf('tfSetBasemap("vector"'), "No signal at a saved Skiing area keeps Winter");
  // "Works with no signal" showed while the phone's own copy (what the map draws with no signal) was still saving
  // (alex 2026-12-18, airplane mode minutes after "Saved": black squares, blurry Winter photos).
  const NO = readFileSync(new URL("../native-offline.js", import.meta.url), "utf8");
  ok(/wait = !!\(p && !p\.saved\)[\s\S]{0,120}ok\.hidden = wait/.test(NO) && /Not ready for no signal yet/.test(NO), "Works with no signal waits for the phone's copy");
  ok(/if \(!synced && !saving && list\.children\.length\) later\(0\)/.test(NO), "Offline maps asks the phone's copies as soon as the list opens");
}

// Native 3D snow forecast slid away and was gone (alex's recording 2026-12-18, Niseko, 2-day forecast): its version
// changed every few seconds while points came in, and each change made the native map drop and repaint every picture.
// native-ground.js now sends a new version of those layers at most every 20 s; avalanche goes at once.
{
  let t = 1e6; const timers = [], sends = [];
  let getter = null;
  const ver = { skisnowfc2: "a.1", avy: "a.1", sunshade: "1001", skielev: "a.1" };
  const ctx = {
    Date: { now: () => t }, setTimeout: (f, ms) => { timers.push([t + ms, f]); return timers.length; }, clearTimeout: () => {},
    document: { querySelectorAll: () => [] }, window: null, Event: class { constructor(n) { this.type = n; } },
    JSON, Object, String, Map, Set, Math, Uint32Array, Uint8Array, DataView, Promise,
  };
  const listeners = {};
  ctx.window = ctx; ctx.addEventListener = (n, f) => { (listeners[n] = listeners[n] || []).push(f); }; ctx.dispatchEvent = (e) => (listeners[e.type] || []).forEach((f) => f(e));
  ctx.Capacitor = { isNativePlatform: () => true };
  ctx.tfNative = { addLayer: (k, f) => { if (k === "ground") getter = f; }, on: () => {}, post: () => {}, isOpen: () => true, send: (k) => { if (k === "ground") sends.push(JSON.parse(getter()).layers.map((l) => l.id + "=" + l.v).join(",")); } };
  ctx.tfGround = Object.fromEntries(Object.keys(ver).map((id) => [id, { on: () => true, ver: () => ver[id], keep: false }]));
  vm.runInNewContext(readFileSync(new URL("../native-ground.js", import.meta.url), "utf8"), ctx);
  getter();   // the map opens
  const run = (until) => { for (;;) { timers.sort((a, b) => a[0] - b[0]); if (!timers.length || timers[0][0] > until) break; const [at, f] = timers.shift(); t = Math.max(t, at); f(); } t = until; };
  for (let i = 2; i <= 9; i++) { ver.skisnowfc2 = "a." + i; ctx.dispatchEvent(new ctx.Event("tf:ground")); run(t + 4000); }   // a new version every 4 s for 32 s
  const snowVers = [...new Set(sends.map((x) => x.split(",")[0]))];
  ok(snowVers.length <= 3, `snow forecast version sent at most every 20 s (${snowVers.length} in 32 s: ${snowVers.join(" ")})`);
  run(t + 25000);
  ok(sends.length && sends[sends.length - 1].includes("skisnowfc2=a.9"), "the newest snow forecast version still goes after the wait");
  ver.avy = "a.2"; ctx.dispatchEvent(new ctx.Event("tf:ground")); run(t + 100);
  ok(sends[sends.length - 1].includes("avy=a.2"), "a new avalanche picture is never held");
  // Review 2026-12-19: only the snow layers wait; sun and shade's slider and the elevation bands go within the usual pace.
  for (let i = 2; i <= 4; i++) { ver.sunshade = String(1000 + i); ctx.dispatchEvent(Object.assign(new ctx.Event("tf:ground"), { detail: { fast: true } })); run(t + 1100); }
  ok(sends[sends.length - 1].includes("sunshade=1004"), "sun and shade's moment is never held");
  ver.skielev = "a.2"; ctx.dispatchEvent(new ctx.Event("tf:ground")); run(t + 4100);
  ok(sends[sends.length - 1].includes("skielev=a.2"), "elevation bands are never held");
}

// Skiing 3D filled the iPhone's memory once tipped to the horizon close up (alex's recording 2026-12-22, "Did not crash but it is
// really slow"): the native map asked for Winter's close-ups to the horizon in zoom 15 squares, 9,306 pictures at once.
// That photo layer is sent with "min" 0 and only near its zoom; the big squares are answered empty, unpainted. Painted
// layers (avalanche, elevation lines) keep their own first zoom, so they still reach the horizon.
{
  const on = {}, posts = [], sends = [], painted = [];
  let getter = null, page = 9;
  const ctx = { Date, setTimeout, clearTimeout, document: { querySelectorAll: () => [] }, window: null, Event: class { constructor(n) { this.type = n; } }, AbortController,
    ImageData: class {}, localStorage: { setItem() {} }, JSON, Object, String, Map, Set, Math, Uint32Array, Uint8Array, DataView, Promise, isFinite };
  ctx.window = ctx; ctx.addEventListener = () => {}; ctx.dispatchEvent = () => {};
  ctx.Capacitor = { isNativePlatform: () => true };
  ctx.tfLeaflet = { getZoom: () => page };
  const list = () => JSON.parse(getter()).layers, has = (l, id) => l.some((x) => x.id === id);
  ctx.tfNative = { addLayer: (k, f) => { getter = f; }, on: (n, f) => (on[n] = on[n] || []).push(f), post: (k, d) => posts.push(d), isOpen: () => true, send: () => sends.push(list()) };
  const layer = (min) => ({ on: () => true, ver: () => "1", min, max: 16, paint: (z) => { painted.push(z); return null; } });
  ctx.tfGround = { winterhd: { ...layer(15), photo: true }, contours: layer(11), avy: layer(8) };
  vm.runInNewContext(readFileSync(new URL("../native-ground.js", import.meta.url), "utf8"), ctx);
  const move = (zoom) => on.moved && on.moved.forEach((f) => f({ zoom }));
  const l0 = list();
  ok(!has(l0, "winterhd") && has(l0, "avy"), "a close-up layer isn't sent to a map far out");
  move(13.5);
  const l1 = sends.at(-1) || [];
  ok(has(l1, "winterhd"), "a close-up layer goes once the map is near its zoom");
  ok(l1.some((x) => x.id === "winterhd" && x.min === 0), "a close-up layer takes big squares far away (min 0)");
  ok([l0, l1].every((l) => l.some((x) => x.id === "avy" && x.min === 8) && l.some((x) => x.id === "contours" && x.min === 11)), "avalanche and elevation lines keep their own first zoom, whatever the map's");
  const n = sends.length;
  move(12.5); move(13.5);
  ok(sends.length === n, "a small zoom back and forth sends nothing again");
  for (const z of [6, 14, 15]) (on.groundTile || []).forEach((f) => f({ r: z, id: "winterhd", z, x: 1, y: 1 }));
  ok(posts.includes("T|6|") && posts.includes("T|14|") && painted.join() === "15", `big far squares are answered empty, never painted (painted ${painted.join()})`);
  move(9);
  ok(!has(sends.at(-1), "winterhd"), "the close-ups leave the map once it is far out");
}

// Elevation lines on: some 300 pictures on a tipped map, and a hot iPhone 16 Pro at 45 frames a second, 55 with them hidden
// (Real iPhone run 51287223886, 2026-12-23). Builds that can ("groundBig") get the same pictures four to a square.
{
  const run = async (can) => {
    const on = {}, posts = [], drawn = []; let getter = null;
    class OffscreenCanvas {
      constructor(w, h) { this.width = w; this.height = h; }
      getContext() { return { drawImage: (im, x, y) => { if (im.at) drawn.push(`${im.at}@${x},${y}`); } }; }
      convertToBlob() { return Promise.resolve({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(this.width)) }); }
    }
    const ctx = { Date, setTimeout, clearTimeout, document: { querySelectorAll: () => [] }, window: null, Event: class {}, AbortController, ImageData: class {}, OffscreenCanvas, btoa,
      localStorage: { setItem() {} }, JSON, Object, String, Map, Set, Math, Uint32Array, Uint8Array, DataView, Promise, isFinite };
    ctx.window = ctx; ctx.addEventListener = () => {}; ctx.dispatchEvent = () => {};
    ctx.Capacitor = { isNativePlatform: () => true };
    ctx.tfNative = { addLayer: (k, f) => { getter = f; }, on: (n, f) => (on[n] = on[n] || []).push(f), post: (k, d) => posts.push(d), isOpen: () => true, send: () => {}, has: (k) => can && k === "groundBig" };
    let fail = false;
    const layer = (o) => ({ on: () => true, ver: () => "1", min: 11, max: 16, ...o, paint: (z, x, y) => { if (fail) throw new Error("no heights"); return Promise.resolve({ at: `${z}/${x}/${y}`, width: 256, height: 256, close() {} }); } });
    ctx.tfGround = { contours: layer({ big: true }), avy: layer({ min: 8 }) };
    vm.runInNewContext(readFileSync(new URL("../native-ground.js", import.meta.url), "utf8"), ctx);
    const ls = JSON.parse(getter()).layers, ask = async (e) => { on.groundTile.forEach((f) => f(e)); await new Promise((r) => setTimeout(r, 20)); };
    await ask({ r: 1, id: "contours", z: 12, x: 5, y: 7, s: can ? 512 : 256 });
    fail = true; await ask({ r: 2, id: "contours", z: 12, x: 6, y: 7, s: can ? 512 : 256 });
    return { c: ls.find((l) => l.id === "contours"), a: ls.find((l) => l.id === "avy"), drawn, posts };
  };
  const big = await run(true), old = await run(false);
  ok(big.c.size === 512 && big.c.min === 10 && big.c.max === 15, `elevation lines go in squares of 512, one zoom out (${JSON.stringify(big.c)})`);
  ok(big.drawn.join(" ") === "13/10/14@0,0 13/11/14@256,0 13/10/15@0,256 13/11/15@256,256", `the same four pictures, each in its place (${big.drawn.join(" ")})`);
  ok(big.a.size === undefined && big.a.min === 8 && big.a.max === 16, "avalanche pictures stay as they are");
  ok(old.c.size === undefined && old.c.min === 11 && old.c.max === 16 && old.drawn.join() === "12/5/7@0,0", "older app builds get the lines as before");
  ok(big.posts.includes("T|2|!") && old.posts.includes("T|2|!"), "one that couldn't be painted is asked again");
  const R = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8"), sw = R("ios-app/plugins/TrailMap/ios/Sources/TrailMap/NativeGround.swift"), ja = R("android-app/plugins/TrailMap/android/src/main/java/com/allduf/trailmap/NativeGround.java");
  ok(/\.tileSize: it\.size/.test(sw) && /"s": big \? 512 : 256/.test(sw) && /set, it\.size\)/.test(ja) && /o\.put\("s", side\)/.test(ja), "iPhone and Android ask for a 512 square as one");
}

console.log(bad ? `${bad} failed` : "Japan avalanche readers: all checks passed");
process.exit(bad ? 1 : 0);
