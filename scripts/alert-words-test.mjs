// Crash alert in plain words (alex 2026-12-12, 12:41: the push on his phone was a list of codes, "crash, app restart ·
// Skiing · native 3D · Ski tab · whole app · iOS 27.2 · iPhone16,2 · version 11597"). Checks the sentence each kind of
// crash line gets (scripts/alert-words.mjs). Run: node scripts/alert-words-test.mjs (the "phone" check runs it).
import { crashPush, crashWords, phoneOf, errorWords, joinDetails, detailWords } from "./alert-words.mjs";
let bad = 0;
const eq = (got, want, what) => { if (got !== want) { bad++; console.log(`FAIL ${what}\n  got:  ${got}\n  want: ${want}`); } };
const devs = new Map([["me", { os: "iOS 27.2 · iPhone16,2", label: "Me" }], ["t1", { os: "iOS 26.1 · iPhone17,1", label: "Mat" }], ["a1", { os: "Android 15 · Pixel 8" }]]);

// alex's crash of 2026-12-12.
const one = crashPush([{ device: "me", what: "app · ski · native 3D · Ski tab · whole app", ms: 11597 }], devs);
eq(one.title, "Trail Finder crashed on your iPhone 15 Pro Max", "title, alex's phone");
eq(one.body, "Your iPhone 15 Pro Max: the app closed by itself in Skiing on the 3D map (Ski tab). No low-memory warning from the phone. iOS 27.2, site version 11597.", "body, alex's phone");

eq(crashWords("app · mtb · flat map · Trails tab · page only · low memory 3 s before, 120 MB free"),
  "the map page reloaded by itself (the app stayed open) in MTB on the flat map (Trails tab). The phone said it was low on memory 3 s before (120 MB free)", "page only, low memory");
eq(crashWords("app · whole app · reopened 4 min later"), "the app closed by itself. It was reopened 4 min later, when this alert was sent. No low-memory warning from the phone", "reopened later, no place");
eq(crashWords("3d · ski · Winter"), "the 3D map restarted in Skiing", "the 3D map's own notice");
eq(crashWords("app · hunt · 3D map · Map tab"), "the app closed by itself in Hunting on the web 3D map (Map tab)", "older app build, web 3D");
eq(phoneOf(devs.get("t1")).phone, "iPhone 16 Pro", "tester iPhone name");
eq(phoneOf(devs.get("a1")).phone, "Pixel 8", "Android model");
eq(phoneOf({ os: "iOS 30.0 · iPhone99,9" }).phone, "iPhone", "unknown iPhone code");
const two = crashPush([{ device: "t1", what: "app · fish · flat map · Map tab", ms: 0 }, { device: "me", what: "app · ski", ms: 1 }], devs);
eq(two.title, "Trail Finder crashed 2 times", "two crashes title");
eq(two.body, "A tester's iPhone 16 Pro: the app closed by itself in Fishing on the flat map (Map tab). iOS 26.1.\nAnd 1 more.", "two crashes body");
// The app's line and the 3D map's notice of one restart: the app's says what closed and the memory.
eq(crashPush([{ device: "me", what: "3d · ski · Winter", app: "app · ski · native 3D · Map tab · whole app · low memory 3 s before, 90 MB free", ms: 0 }], devs).body,
  "Your iPhone 15 Pro Max: the app closed by itself in Skiing on the 3D map (Map tab). The phone said it was low on memory 3 s before (90 MB free). iOS 27.2.", "merged restart keeps the app's line");
// alex's second crash of 2026-12-12, told 75 min later on the version it reopened on.
eq(crashPush([{ device: "me", what: "app · ski · native 3D · Map tab · whole app · reopened 75 min later", ms: 11622 }], devs).body,
  "Your iPhone 15 Pro Max: the app closed by itself in Skiing on the 3D map (Map tab). It was reopened 75 min later, when this alert was sent. No low-memory warning from the phone. iOS 27.2, site version 11622 when reopened.", "late crash");
// The website.
devs.set("w1", { os: "Web · Safari on iPhone" });
eq(crashPush([{ device: "w1", what: "app · mtb · flat map · Map tab", ms: 5 }], devs).body, "The website (Safari on iPhone): the page reloaded by itself in MTB on the flat map (Map tab). Site version 5.", "website reload");
eq(errorWords({ e: { device: "me", what: "TypeError: x is null at https://trailfinderapp.ca/a.js?v=1:3" }, n: 2, phones: new Set(["me"]) }, devs),
  "New error on your iPhone 15 Pro Max, 2 times: TypeError: x is null at https://trailfinderapp.ca/a.js", "error line");
// The phone's own crash record, sent in two parts (usage.js, alex 2026-12-13).
const parts = joinDetails([
  { id: 2, device: "me", at: "2026-12-13T17:34:50Z", ms: 1, what: "Crash details 2/2:  < App+0x1234" },
  { id: 1, device: "me", at: "2026-12-13T17:34:50Z", ms: 1, what: "Crash details 1/2: EXC_BAD_ACCESS SIGSEGV · MapLibre+0x7a9f0" },
  { id: 3, device: "a1", at: "2026-12-13T17:40:00Z", ms: 1, what: "Crash details: closed for low memory · on screen · 812 MB used" }]);
eq(parts.length, 2, "two records");
eq(detailWords(parts.find((p) => p.device === "me"), devs), "What crashed on your iPhone 15 Pro Max: EXC_BAD_ACCESS SIGSEGV · MapLibre+0x7a9f0 < App+0x1234", "iPhone record joined");
eq(detailWords(parts.find((p) => p.device === "a1"), devs), "What crashed on a tester's Pixel 8: closed for low memory · on screen · 812 MB used", "Android record");
// A later part whose start was in an earlier check isn't shown cut in two.
eq(joinDetails([{ id: 9, device: "me", at: "2026-12-13T17:34:50Z", ms: 1, what: "Crash details 2/2:  < App+0x1234" }]).length, 0, "orphan part left out");
// Nothing meant for us: no codes, no undefined.
for (const p of [one, two]) if (/undefined|NaN|null|iPhone\d+,\d|·/.test(p.title + p.body)) { bad++; console.log("FAIL codes in: " + p.title + " / " + p.body); }
if (bad) { console.log(`${bad} failed`); process.exit(1); }
console.log("Crash alert words: all good");
