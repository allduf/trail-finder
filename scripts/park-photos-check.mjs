// Two gaps found in the check of 20 legal basics (alex 2026-12-28), so they can't come back:
// - 47 trail photos were shown from resorts' websites with no written OK: data/trail-info.json "photos" now holds page
//   links only. Fails on a picture address there, or on index.html drawing one.
// - the privacy page said the visit count sends "nothing else" while visitors.js also sent app, phone or computer, and
//   said nothing of the webcam players and their cookies. Fails if either is missing, in English or French.
import { readFileSync } from "node:fs";
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const info = JSON.parse(read("data/trail-info.json")), index = read("index.html"), privacy = read("privacy.html");
const bad = [];
for (const p of info.photos || []) {
  const who = `trail-info.json photos, ${p.n && p.n[0]}`, src = info.src[p.s];
  const extra = Object.keys(p).filter((k) => !["s", "n", "page", "c", "r"].includes(k));
  if (extra.length) bad.push(`${who}: "${extra.join('", "')}" (a link only: s, n, page)`);
  if (!src || !/^https:\/\//.test(p.page || src.url || "")) bad.push(`${who}: no page to link to`);
  if (/\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(p.page || "")) bad.push(`${who}: links to a picture, not a page`);
}
if (!/parkPhotoLinks/.test(index)) bad.push("index.html no longer has parkPhotoLinks (the links to the parks' photo pages)");
if (/kind/.test(read("visitors.js")) && !(/whether it is the app, a phone or a computer/.test(privacy) && /s’il s’agit de l’application, d’un téléphone ou d’un ordinateur/.test(privacy)))
  bad.push("privacy.html doesn't say the visit count also sends app, phone or computer (English and French)");
const hosts = [["YouTube", /youtube/], ["Skaping", /skaping/], ["Brownrice", /brownrice/], ["IPCamLive", /ipcamlive/]];
const cams = JSON.stringify(JSON.parse(read("data/webcams.json")).cams.map((c) => c.embed || ""));
for (const [name, re] of hosts) if (re.test(cams) && privacy.split(name).length < 3) bad.push(`privacy.html doesn't name the webcam player ${name} (English and French)`);
if (!/<b>Cookies:<\/b>/.test(privacy) || !/<b>Témoins \(cookies\) :<\/b>/.test(privacy)) bad.push("privacy.html has no Cookies paragraph (English and French)");
// The page said "You can use all of it without an account" while saving maps offline asked for one (2026-12-28).
if (/tfAccount\.require\(/.test(read("offline.js")) && !(/saving maps offline and posting for other riders \(reports, grades, photos, trails\) need a free one/.test(privacy) && /enregistrer des cartes hors ligne et publier pour les autres \(rapports, cotes, photos, sentiers\) en demandent un/.test(privacy)))
  bad.push("privacy.html doesn't say that saving maps offline needs a free account (English and French)");
// The page said a trip's return time stays on the phone even when signed in, while trips are saved to the account
// (alarms test 2027-01-02, alex: correct the sentence).
if (/"hikeTrips"/.test(read("account.js")) && !(/time to call for help\) is kept with the trip: on your phone and, if you're signed in, in your account/.test(privacy) && /est gardé avec le voyage : sur votre téléphone et, si vous êtes connecté, dans votre compte/.test(privacy)))
  bad.push("privacy.html doesn't say that a trip's plan is saved to the account (English and French)");
if (bad.length) { console.error(`Park photos and privacy page: ${bad.length} problem(s):\n  ${bad.slice(0, 20).join("\n  ")}`); process.exit(1); }
console.log(`Park photos: ${info.photos.length} links, no pictures. Privacy page names the visit count, webcam players and cookies.`);
