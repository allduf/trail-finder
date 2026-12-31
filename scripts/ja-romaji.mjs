// A Japanese name in letters alex can read (alex's Niseko recording in airplane mode, 2026-12-30: a campsite showed only
// 冷水かっこうの里キャンプ場, and "Translate the name" needs the internet). Common words get their English one, the rest its
// reading in Hepburn letters, from kuromoji (Apache-2.0, a dictionary of readings, installed by japan-data.yml while the
// data is built: nothing of it goes to the phones). Place names can have a reading the dictionary doesn't know, so the
// card says it was read automatically and may be wrong.
import { createRequire } from "node:module";

const JA = /[\u3040-\u30ff\u4e00-\u9fff々〆ヶ]/;
export const isJa = (s) => JA.test(String(s || ""));

// Longest first where one holds another.
const WORDS = [["道の駅", "Michi-no-Eki"], ["オートキャンプ場", "Auto Campground"], ["キャンプ場", "Campground"], ["キャンプサイト", "Campsite"], ["キャンプ", "Camp"], ["野営場", "Campground"], ["野営指定地", "Campground"],
  ["日帰り温泉", "Day Onsen"], ["温泉", "Onsen"], ["露天風呂", "Outdoor Bath"], ["公衆浴場", "Public Bath"], ["共同浴場", "Public Bath"], ["足湯", "Foot Bath"], ["スーパー銭湯", "Super Sento"], ["銭湯", "Sento"],
  ["サービスエリア", "Service Area"], ["パーキングエリア", "Parking Area"], ["駐車場", "Parking"], ["RVパーク", "RV Park"], ["オートパーク", "Auto Park"], ["森林公園", "Forest Park"], ["運動公園", "Sports Park"], ["公園", "Park"],
  ["フェリーターミナル", "Ferry Terminal"], ["フェリー", "Ferry"], ["ターミナル", "Terminal"], ["コインランドリー", "Coin Laundry"], ["ランドリー", "Laundry"], ["サービスステーション", "Service Station"], ["ガソリンスタンド", "Gas Station"], ["給油所", "Gas Station"], ["ステーション", "Station"],
  ["海水浴場", "Beach"], ["スキー場", "Ski Area"], ["ホテル", "Hotel"], ["ロッジ", "Lodge"], ["ハウス", "House"], ["ビレッジ", "Village"], ["ヴィレッジ", "Village"], ["センター", "Center"], ["リゾート", "Resort"], ["ファミリー", "Family"],
  ["グリーン", "Green"], ["グランド", "Grand"], ["フィンランド", "Finland"], ["ハイランド", "Highland"], ["ランドマーク", "Landmark"], ["リバー", "River"], ["アルプス", "Alps"], ["レイク", "Lake"], ["ランド", "Land"], ["パーク", "Park"], ["ビーチ", "Beach"], ["アウトドア", "Outdoor"], ["フィールド", "Field"], ["セルフ", "Self"], ["スパ", "Spa"], ["サウナ", "Sauna"],
  ["エネオス", "ENEOS"], ["出光", "Idemitsu"], ["昭和シェル", "Showa Shell"], ["コスモ石油", "Cosmo Oil"], ["石油", "Oil"], ["エッソ", "Esso"], ["モービル", "Mobil"], ["ホクレン", "Hokuren"], ["支店", "Branch"], ["営業所", "Branch"], ["直売所", "Farm Shop"], ["農園", "Farm"], ["牧場", "Ranch"], ["広場", "Plaza"], ["漁港", "Fishing Port"],
  ["アイランド", "Island"], ["マリーン", "Marine"], ["ガーデン", "Garden"], ["プラザ", "Plaza"], ["ビュー", "View"], ["ドーム", "Dome"], ["トイレ", "Toilets"], ["コミュニティ", "Community"], ["フラワー", "Flower"], ["ドライブイン", "Drive-in"], ["ハイウェイ", "Highway"], ["オアシス", "Oasis"], ["キャンピングカー", "Camper"], ["オートサイト", "Auto Site"], ["ダム", "Dam"], ["リバーサイド", "Riverside"], ["シーサイド", "Seaside"], ["ヒル", "Hill"], ["スポーツ", "Sports"], ["プール", "Pool"], ["(上り)", "(inbound)"], ["(下り)", "(outbound)"], ["店", "Store"],
  // Places the dictionary reads another way.
  ["白馬", "Hakuba"], ["高原", "Kōgen"], ["ニセコ", "Niseko"], ["ルスツ", "Rusutsu"], ["妙高", "Myōkō"], ["小谷", "Otari"], ["小布施", "Obuse"], ["旭岳", "Asahidake"], ["十勝岳", "Tokachidake"], ["白金", "Shirogane"], ["白骨", "Shirahone"],
  ["安曇野", "Azumino"], ["千曲市", "Chikuma-shi"], ["望羊中山", "Bōyō Nakayama"], ["幽泉閣", "Yūsenkaku"], ["綺羅", "Kira"], ["駅前", "Ekimae"]];
const GLOSS = new Map(WORDS), WORD_RE = new RegExp(WORDS.map(([w]) => w.replace(/[()]/g, "\\$&")).sort((a, b) => b.length - a.length).join("|"), "g");
// The words of WORDS in a name. A word in katakana counts only where the whole run of katakana it sits in is made of them
// (グリーン + パーク), or at the start or end of the run with 3 letters or more (アクア + ランド). Longer words that hold
// another one by chance (フィンランド) are in WORDS themselves.
export function glossed(s) {
  const hits = [...s.matchAll(WORD_RE)].map((m) => ({ w: m[0], at: m.index, end: m.index + m[0].length }));
  const kata = /^[\u30a1-\u30fa\u30fc]+$/;
  const whole = [...s.matchAll(/[\u30a1-\u30fa\u30fc]+/g)].map((m) => ({ at: m.index, end: m.index + m[0].length }))
    .filter((r) => { let to = r.at; for (const h of hits) if (h.at === to && to < r.end) to = h.end; return to >= r.end; });
  return hits.filter((h) => !kata.test(h.w) || whole.some((r) => h.at >= r.at && h.end <= r.end)
    || (h.w === "ニセコ" || h.w === "ルスツ") || (h.w.length > 2 && (h.at === 0 || !kata.test(s[h.at - 1]) || !kata.test(s[h.end] || " "))));
}

const ROWS = { "": "アイウエオ", k: "カキクケコ", s: "サシスセソ", t: "タチツテト", n: "ナニヌネノ", h: "ハヒフヘホ", m: "マミムメモ", r: "ラリルレロ", g: "ガギグゲゴ", z: "ザジズゼゾ", d: "ダヂヅデド", b: "バビブベボ", p: "パピプペポ" };
const KANA = { シ: "shi", チ: "chi", ツ: "tsu", フ: "fu", ジ: "ji", ヂ: "ji", ヅ: "zu", ヤ: "ya", ユ: "yu", ヨ: "yo", ワ: "wa", ヲ: "o", ヴ: "vu", ヱ: "e", ヰ: "i", ン: "n" };
for (const [c, row] of Object.entries(ROWS)) [...row].forEach((k, i) => { if (!KANA[k]) KANA[k] = c + "aiueo"[i]; });
const SMALL = { ャ: "ya", ュ: "yu", ョ: "yo", ァ: "a", ィ: "i", ゥ: "u", ェ: "e", ォ: "o", ヮ: "wa" };
export function hepburn(kana) {
  const s = String(kana || "").replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
  let out = "", twice = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i], next = SMALL[s[i + 1]];
    if (c === "ッ") { twice = true; continue; }
    if (c === "ー") { out += "-"; continue; }
    let r = KANA[c] ?? SMALL[c] ?? c;
    if (next && KANA[c]) {
      r = /^ya|^yu|^yo/.test(next) ? (/^(sh|ch|j)i$/.test(r) ? r.slice(0, -1) + next[1] : r.slice(0, -1) + next)
        : r === "u" ? "w" + next : r.replace(/[aiueo]$/, "") + next;
      i++;
    }
    if (twice) { r = (r.startsWith("ch") ? "t" : /^[a-z]/.test(r) && !/^[aiueo]/.test(r) ? r[0] : "") + r; twice = false; }
    out += r;
  }
  return out.replace(/a-/g, "ā").replace(/i-/g, "ī").replace(/u-/g, "ū").replace(/e-/g, "ē").replace(/o-/g, "ō").replace(/-/g, "")
    .replace(/ou|oo/g, "ō").replace(/uu/g, "ū");
}
const cap = (w) => (w ? w[0].toUpperCase() + w.slice(1) : "");

export async function reader() {
  const req = createRequire(import.meta.url), kuromoji = req("kuromoji");
  const dic = req.resolve("kuromoji").replace(/src[\\/]kuromoji\.js$/, "dict/");
  const tok = await new Promise((ok, no) => kuromoji.builder({ dicPath: dic }).build((e, t) => (e ? no(e) : ok(t))));
  const read = (part) => {
    const out = [];
    let kanaRun = "";   // a run written in kana, read whole: the dictionary cuts names it doesn't know in bits (たまがわ)
    const flush = () => { if (kanaRun) out.push({ w: cap(hepburn(kanaRun)) }); kanaRun = ""; };
    for (const t of tok.tokenize(part)) {
      const w = t.surface_form, kana = t.reading && t.reading !== "*" ? t.reading : w;
      if (/^[\u3040-\u30ff]+$/.test(w) && w !== "の") { kanaRun += w; continue; }
      flush();
      if (!JA.test(w)) { if (w.trim()) out.push({ w: w.trim(), raw: true }); continue; }
      if (/[\u4e00-\u9fff々〆]/.test(kana)) return null;   // a word with no reading: no name rather than half of one
      const h = hepburn(kana);
      // の between two words stays small; an ending (川, 湖, 店, 館) joins the word before it.
      if (w === "の") out.push({ w: h });
      else if (t.pos_detail_1 === "接尾" && out.length && !out.at(-1).raw) out.at(-1).w += "-" + h;
      else out.push({ w: cap(h) });
    }
    flush();
    return out.map((o) => o.w).join(" ");
  };
  // The name in readable letters, or "" (already in letters, or a word it can't read).
  return (name) => {
    let s = String(name || "").normalize("NFKC");
    if (!isJa(s)) return "";
    s = s.replace(/[「」『』【】〈〉《》\[\]"“”]/g, " ").replace(/[・･／|]/g, " ").replace(/\s*;\s*/g, " / ").replace(/(?<=[\u3040-\u30ff])[~～〜](?=[\u3040-\u30ff])/g, "ー").replace(/[~～〜]/g, " ").replace(/乃|(?<=[\u4e00-\u9fff])[之ノ](?=湯)/g, "の");
    const parts = [];
    let at = 0;
    for (const m of [...glossed(s).map((h) => ({ index: h.at, 0: h.w })), { index: s.length, 0: "" }]) {
      const before = s.slice(at, m.index);
      if (before.trim()) { const r = JA.test(before) ? read(before) : before.trim(); if (r == null) return ""; parts.push(r); }
      if (m[0]) parts.push(GLOSS.get(m[0]));
      at = m.index + m[0].length;
    }
    const r = parts.join(" ").replace(/\s+([,.)])/g, "$1").replace(/([(])\s+/g, "$1").replace(/\s+/g, " ").trim();
    return JA.test(r) ? "" : cap(r);
  };
}
