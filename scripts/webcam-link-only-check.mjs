// Webcam owners who allow a link only never have their pictures shown (Nova Scotia Webcams for Ski Wentworth,
// 2026-12-15: "Linking the cameras from your page is ok. Please do not embed any images directly.").
// Fails when:
// - an owner marked linkOnly in data/webcams.json is missing from webcams.js's LINK_ONLY list (the list in the code keeps
//   the rule even for a phone that still has an older webcams.json cached), or the other way round;
// - a cam of a link-only owner has an img, embed or feed (a picture, a player or a newest-picture feed);
// - a link-only cam has no webcam page to link to;
// - webcams.js stops taking the pictures off link-only cams when the list loads, or stops refusing them in imgTag/frame.
// The phone test also opens the Ski Wentworth card and fails on any picture, frame or video in it.
import fs from "fs";
import path from "path";

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
const data = JSON.parse(fs.readFileSync(path.join(ROOT, "data/webcams.json"), "utf8"));
const js = fs.readFileSync(path.join(ROOT, "webcams.js"), "utf8");
const bad = [];

const codeList = ((js.match(/const LINK_ONLY = \[([^\]]*)\]/) || [])[1] || "").match(/"[^"]+"/g)?.map((s) => s.slice(1, -1)) || [];
if (!codeList.length) bad.push("webcams.js has no LINK_ONLY list");
const owners = data.owners || {};
const dataList = Object.keys(owners).filter((k) => owners[k].linkOnly);
for (const k of dataList) if (!codeList.includes(k)) bad.push(`owner "${k}" is linkOnly in data/webcams.json but not in webcams.js LINK_ONLY`);
for (const k of codeList) {
  if (!owners[k]) bad.push(`LINK_ONLY names "${k}", which isn't an owner in data/webcams.json`);
  else if (!owners[k].linkOnly) bad.push(`owner "${k}" is in LINK_ONLY but not marked linkOnly in data/webcams.json`);
}
const linkOnly = new Set([...codeList, ...dataList]);
for (const c of data.cams || []) {
  if (!linkOnly.has(c.owner)) continue;
  for (const k of ["img", "embed", "feed"]) if (c[k]) bad.push(`${c.id}: link-only owner "${c.owner}" but the cam has "${k}"`);
  if (!(c.page || (owners[c.owner] || {}).page)) bad.push(`${c.id}: link-only cam with no webcam page to link to`);
}
if (!/linkOnly\(c\) \? \{ \.\.\.c, img: "", embed: "", feed: "", linkOnly: true \}/.test(js)) bad.push("webcams.js no longer takes img/embed/feed off link-only cams when the list loads");
if (!/const imgTag = \(c, [^)]*\) => \(c\.linkOnly \? ""/.test(js)) bad.push("webcams.js imgTag no longer refuses link-only cams");
if (!/const frame = \(c, src\) => \(c\.linkOnly \? ""/.test(js)) bad.push("webcams.js frame no longer refuses link-only cams");

if (bad.length) { console.error(`Link-only webcams: ${bad.length} problem(s):\n  ${bad.join("\n  ")}`); process.exit(1); }
console.log(`Link-only webcams: ${linkOnly.size} owner(s) (${[...linkOnly].join(", ")}), no pictures.`);
