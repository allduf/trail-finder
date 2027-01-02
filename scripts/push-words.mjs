// The words of the phone alerts (scripts/push-loam.mjs), in English and in Canadian French (full French check 2026-12-28:
// every alert came in English on a phone with the app in French, avalanche danger included). A phone in French says so
// in what it saves (notify.js pushWatch: l: "fr"). Avalanche words are Avalanche Canada's own in both languages, and
// the rating, band and day come as they are: this file only writes them. t: the app's own French (scripts/i18n), for
// names it has a word for (a fish, "Other trails in Whistler").
// The app's French as a function: the built i18n-fr.js, made here when it isn't there. Null when it can't be read.
import { existsSync, readFileSync } from "node:fs";
export async function appFrench() {
  try {
    const file = new URL("../i18n-fr.js", import.meta.url);
    if (!existsSync(file)) await import("./i18n/build.mjs");
    const window = { tfLang: {} }, noop = () => {};
    const document = { documentElement: {}, head: { appendChild: noop }, createElement: () => ({}), addEventListener: noop };
    new Function("window", "document", "MutationObserver", readFileSync(file, "utf8"))(window, document, class { observe() {} });
    return window.tfLang.t;
  } catch (e) { console.log(`The app's French couldn't be read (${e.message}): names stay as they are.`); return null; }
}

const DANGER = { en: ["No rating", "Low", "Moderate", "Considerable", "High", "Extreme"], fr: ["Aucun indice", "Faible", "Modéré", "Considérable", "Élevé", "Extrême"] };
const BAND = { en: { alp: "alpine", tln: "treeline", btl: "below treeline" }, fr: { alp: "alpin", tln: "limite forestière", btl: "sous la limite forestière" } };
const more = (xs, n, and) => xs.slice(0, n).join(", ") + (xs.length > n ? and(xs.length - n) : "");
const span = (vs, to) => { const lo = Math.min(...vs), hi = Math.max(...vs); return lo === hi ? `Loam ${lo}` : `Loam ${lo} ${to} ${hi}`; };

const EN = {
  list: (xs, n) => more(xs, n, (k) => ` and ${k} more`),
  body: (lines, end) => lines.slice(0, 5).join("\n") + (lines.length > 5 ? `\nand ${lines.length - 5} more` : "") + (end ? `\n${end}` : ""),
  // Loam: a To ride trail, an area with its trails, and the same for a coming day.
  loamTitle: (names) => `Likely prime loam: ${EN.list(names, 2)}`,
  loamRide: (n, v) => `${n} (To ride, Loam ${v})`,
  loamArea: (n, vs) => `${n}: ${vs.length} trail${vs.length > 1 ? "s" : ""}, ${span(vs, "to")}`,
  soonTitle: (day, names) => `Likely prime loam ${day}: ${EN.list(names, 2)}`,
  soonRide: (n, day, v) => `${n} (To ride): ${day}, Loam ${v}`,
  soonArea: (n, day, vs) => `${n}: ${day}, ${vs.length} trail${vs.length > 1 ? "s" : ""}, ${span(vs, "to")}`,
  // New trails: z is the region's name.
  newOne: (n) => `New trail: ${n || "Unnamed trail"}`,
  newMany: (n) => `${n} new trails`,
  newWhere: (z) => `Just mapped on OpenStreetMap ${EN.inZone(z)}.`,
  newNamed: (n, z) => `${n} (${z})`,
  newUnnamed: (n, z) => `${n} unnamed ${EN.inZone(z)}`,
  inZone: (z) => (/^Around /.test(z) ? z.replace(/^A/, "a") : `in ${z}`),
  // Avalanche: "Considerable in the alpine and treeline today".
  avyTitle: (names) => `⚠ Avalanche danger up: ${EN.list(names, 2)}`,
  avyEnd: "Read the full forecast before you go.",
  spaw: " · Special Public Avalanche Warning in effect",
  inBands: (ks) => (ks.length === 3 ? "in all bands" : ks.length === 1 && ks[0] === "btl" ? "below treeline" : `in the ${ks.map((k) => BAND.en[k]).join(" and ")}`),
  avyArea: (n, r, ks, day) => `${n}: ${DANGER.en[r]}${ks.length ? ` ${EN.inBands(ks)}` : ""} ${day}`,
  rated: (x) => `${DANGER.en[x.r]} ${EN.inBands([x.band])}`,
  // A tour: its light, or its own rating when one of its bands has none (gaps: [[band, Avalanche Canada's word]]).
  tourGaps: (n, own, day, gaps, top) => `${n}: ${EN.rated(own)} ${day} (${gaps.map(([b, w]) => `${BAND.en[b]}: ${w}`).join(", ")}${top ? `; light from the day's highest: ${EN.rated(top)}` : ""})`,
  tourLight: (n, light, day, own, top) => `${n}: ${light} ${day} (${top ? `day's highest: ${EN.rated(top)}; this tour: ${EN.rated(own)}` : EN.rated(own)})`,
  // Fresh stocking: fish [[number, species]], md "12-07".
  fishTitle: (names) => `🎣 Just stocked: ${EN.list(names, 2)}`,
  fishLine: (n, fish, md) => `${n}: ${fish.map(([q, sp]) => `${q ? q.toLocaleString("en-CA") + " " : ""}${(sp || "fish").toLowerCase()}`).join(", ")} (${md})`,
  day: (d) => d, name: (n) => n,
};

const DAY_FR = { today: "aujourd'hui", tomorrow: "demain", monday: "lundi", tuesday: "mardi", wednesday: "mercredi", thursday: "jeudi", friday: "vendredi", saturday: "samedi", sunday: "dimanche" };
const LIGHT_FR = { "Normal caution": "Prudence", "Extra caution": "Prudence accrue", "Not recommended": "Non recommandé" };
const MONTH_FR = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juill.", "août", "sept.", "oct.", "nov.", "déc."];
const french = (t) => {
  const tr = (s) => (t ? t(s) : s), s = (n) => (n > 1 ? "s" : "");
  const F = {
    list: (xs, n) => more(xs, n, (k) => ` et ${k} autre${s(k)}`),
    body: (lines, end) => lines.slice(0, 5).join("\n") + (lines.length > 5 ? `\net ${lines.length - 5} autre${s(lines.length - 5)}` : "") + (end ? `\n${end}` : ""),
    loamTitle: (names) => `Loam probablement parfait : ${F.list(names, 2)}`,
    loamRide: (n, v) => `${n} (À rouler, Loam ${v})`,
    loamArea: (n, vs) => `${n} : ${vs.length} sentier${s(vs.length)}, ${span(vs, "à")}`,
    soonTitle: (day, names) => `Loam probablement parfait ${day} : ${F.list(names, 2)}`,
    soonRide: (n, day, v) => `${n} (À rouler) : ${day}, Loam ${v}`,
    soonArea: (n, day, vs) => `${n} : ${day}, ${vs.length} sentier${s(vs.length)}, ${span(vs, "à")}`,
    newOne: (n) => `Nouveau sentier : ${n || "Sentier sans nom"}`,
    newMany: (n) => `${n} nouveaux sentiers`,
    newWhere: (z) => `Tout juste ajouté sur OpenStreetMap (${z}).`,
    newNamed: (n, z) => `${n} (${z})`,
    newUnnamed: (n, z) => `${n} sans nom (${z})`,
    avyTitle: (names) => `⚠ Danger d'avalanche en hausse : ${F.list(names, 2)}`,
    avyEnd: "Lisez la prévision complète avant de partir.",
    spaw: " · Avertissement spécial d’avalanche pour le public en vigueur",
    inBands: (ks) => (ks.length === 3 ? "dans toutes les bandes d'altitude" : ks.map((k) => ({ alp: "en alpin", tln: "à la limite forestière", btl: "sous la limite forestière" })[k]).join(" et ")),
    avyArea: (n, r, ks, day) => `${n} : ${DANGER.fr[r]}${ks.length ? ` ${F.inBands(ks)}` : ""} ${day}`,
    rated: (x) => `${DANGER.fr[x.r]} ${F.inBands([x.band])}`,
    tourGaps: (n, own, day, gaps, top) => `${n} : ${F.rated(own)} ${day} (${gaps.map(([b, w]) => `${BAND.fr[b]} : ${tr(w)}`).join(", ")}${top ? `; feu selon l'indice le plus élevé du jour : ${F.rated(top)}` : ""})`,
    tourLight: (n, light, day, own, top) => `${n} : ${LIGHT_FR[light] || light} ${day} (${top ? `indice le plus élevé du jour : ${F.rated(top)}; cette sortie : ${F.rated(own)}` : F.rated(own)})`,
    fishTitle: (names) => `🎣 Tout juste ensemencé : ${F.list(names, 2)}`,
    fishLine: (n, fish, md) => `${n} : ${fish.map(([q, sp]) => `${sp ? tr(sp).toLowerCase() : "poissons"}${q ? ` (${q.toLocaleString("en-CA").replace(/,/g, "\u00a0")})` : ""}`).join(", ")}, ${+md.slice(3) === 1 ? "1er" : +md.slice(3)} ${MONTH_FR[md.slice(0, 2) - 1]}`,
    day: (d) => DAY_FR[String(d).toLowerCase()] || tr(d),
    // The app's own names only ("Other trails in Whistler", "Around Bromont", "your area"): a trail keeps its name.
    name: (n) => (/^(Other trails |Around |your area$)/.test(n) ? tr(n) : n),
  };
  // A no-break space before a colon, as on the page (OQLF).
  return Object.fromEntries(Object.entries(F).map(([k, f]) => [k, typeof f === "function" ? (...a) => { const r = f(...a); return typeof r === "string" ? r.replace(/ :(?=\s|$)/g, "\u00a0:") : r; } : f]));
};
export const pushWords = (lang, t) => (lang === "fr" ? french(t) : EN);
