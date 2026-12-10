// Quiet TestFlight updates (alex 2026-12-10: "i just dont want to spam tester with email when we produce multiple build
// in a week"). After the "iPhone app" workflow uploads a build, this puts it in the external TestFlight group "Friends"
// with "Automatically notify testers" OFF, so testers with automatic updates get it without an email, and submits it for
// Beta App Review when Apple asks for one. alex sends one email himself when a build is worth trying (App Store Connect
// > TestFlight > the build > Notify Testers, or this workflow run by hand with "notify" ticked).
// See .github/workflows/testflight-friends.yml.
//
// Run: ASC_KEY_ID=... ASC_ISSUER_ID=... ASC_KEY_P8="$(cat AuthKey.p8)" BUILD=307 node scripts/testflight-friends.mjs
// Optional: GROUP (Friends), BUNDLE (com.allduf.trailfinder), NOTIFY=1 (also send testers one email for this build),
// WAIT_MIN (how long to wait for Apple to finish processing, 60), DRY=1 (read only, change nothing).

import { createSign } from "node:crypto";
import { appendFile } from "node:fs/promises";
import { appendFileSync } from "node:fs";

// Pasted secrets often carry a stray space or line break (ios-app.yml trims them the same way).
const ASC_KEY_ID = (process.env.ASC_KEY_ID || "").replace(/\s+/g, ""), ASC_ISSUER_ID = (process.env.ASC_ISSUER_ID || "").replace(/\s+/g, "");
const GROUP = process.env.GROUP || "Friends", BUNDLE = process.env.BUNDLE || "com.allduf.trailfinder";
const BUILD = String(process.env.BUILD || "").trim();
const NOTIFY = process.env.NOTIFY === "1" || process.env.NOTIFY === "true";
const DRY = !!process.env.DRY;
const WAIT_MIN = Number(process.env.WAIT_MIN || 60);
// Used only when no earlier build in the group has a "What to Test" text to carry over (external builds need one).
const DEFAULT_WHATS_NEW = "Fixes and improvements. Please use Send feedback in the app to tell us what you find.";
const HOST = "https://api.appstoreconnect.apple.com";

if (!ASC_KEY_ID || !ASC_ISSUER_ID || !process.env.ASC_KEY_P8) { console.log("No App Store Connect key secrets: nothing to do."); process.exit(0); }

const body = process.env.ASC_KEY_P8.replace(/\r/g, "").replace(/-----(BEGIN|END) PRIVATE KEY-----/g, "").replace(/\s+/g, "");
const pem = `-----BEGIN PRIVATE KEY-----\n${body.match(/.{1,64}/g).join("\n")}\n-----END PRIVATE KEY-----\n`;
const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
// Apple tokens last at most 20 minutes and the wait below can be longer, so a fresh one is made every 10 minutes.
let jwt = "", jwtAt = 0;
function token() {
  const now = Math.floor(Date.now() / 1000);
  if (jwt && now - jwtAt < 600) return jwt;
  const head = `${b64({ alg: "ES256", kid: ASC_KEY_ID, typ: "JWT" })}.${b64({ iss: ASC_ISSUER_ID, iat: now, exp: now + 1100, aud: "appstoreconnect-v1" })}`;
  jwt = `${head}.${createSign("SHA256").update(head).sign({ key: pem, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
  jwtAt = now;
  return jwt;
}

async function asc(path, method = "GET", data, okStatus = []) {
  if (DRY && method !== "GET") { console.log(`Dry run: would ${method} ${path}`); return {}; }
  const r = await fetch(`${HOST}${path}`, {
    method, body: data && JSON.stringify(data),
    headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json" },
  });
  if (okStatus.includes(r.status)) return { status: r.status, text: await r.text() };
  if (!r.ok) throw new Error(`App Store Connect ${method} ${path.split("?")[0]}: ${r.status} ${(await r.text()).slice(0, 400)}`);
  return r.status === 204 ? {} : r.json();
}
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const log = [];
const say = (s) => { console.log(s); log.push(s); };
let summed = false;
async function summary() {
  if (summed) return;
  summed = true;
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `## TestFlight "${GROUP}"\n\n${log.map((l) => `- ${l}`).join("\n")}\n`);
}

// The job summary is written even when a step below fails, so it shows how far it got.
process.on("exit", (code) => { if (code && process.env.GITHUB_STEP_SUMMARY && !summed) { summed = true;
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## TestFlight "${GROUP}"\n\n${log.map((l) => `- ${l}`).join("\n")}\n- Stopped with an error: see the log.\n`); } });
const app = (await asc(`/v1/apps?filter[bundleId]=${encodeURIComponent(BUNDLE)}&limit=1`)).data[0];
if (!app) throw new Error(`No app with bundle id ${BUNDLE}`);
const groups = (await asc(`/v1/apps/${app.id}/betaGroups?limit=200`)).data;
const group = groups.find((g) => g.attributes.name.trim().toLowerCase() === GROUP.toLowerCase());
if (!group) throw new Error(`No TestFlight group named "${GROUP}" (groups: ${groups.map((g) => g.attributes.name).join(", ")})`);
if (group.attributes.isInternalGroup) throw new Error(`"${GROUP}" is an internal group; this script is for the external one.`);

// 1. Find the build (newest one if no number given) and wait until Apple has processed it.
async function findBuild() {
  const q = BUILD ? `&filter[version]=${encodeURIComponent(BUILD)}` : "";
  return (await asc(`/v1/builds?filter[app]=${app.id}${q}&sort=-uploadedDate&limit=1&include=buildBetaDetail`));
}
// Emails off as soon as the build shows up (it can be changed while Apple still processes it), and again once processed.
async function emailsOff(found) {
  const b = found.data[0];
  const d = (found.included || []).find((i) => i.type === "buildBetaDetails")
    || (await asc(`/v1/builds/${b.id}/buildBetaDetail`)).data;
  if (d.attributes.autoNotifyEnabled !== false) {
    await asc(`/v1/buildBetaDetails/${d.id}`, "PATCH", { data: { type: "buildBetaDetails", id: d.id, attributes: { autoNotifyEnabled: false } } });
  }
  return d;
}
let found, build, early = false;
const until = Date.now() + WAIT_MIN * 60000;
for (;;) {
  found = await findBuild();
  build = found.data[0];
  if (build && !early) { try { await emailsOff(found); early = true; } catch (e) { console.log(`Emails off not taken yet (${e.message.slice(0, 120)}), trying again after processing.`); } }
  const state = build && build.attributes.processingState;
  if (state === "VALID") break;
  if (state === "FAILED" || state === "INVALID") throw new Error(`Build ${BUILD || build.attributes.version}: Apple's processing says ${state}.`);
  if (Date.now() > until) throw new Error(`Build ${BUILD || "(newest)"} still ${state ? `"${state}"` : "not in App Store Connect"} after ${WAIT_MIN} min. Run this workflow again by hand later.`);
  console.log(`Build ${BUILD || "(newest)"}: ${state ? state.toLowerCase() : "not uploaded yet"}, waiting...`);
  await sleep(60000);
}
const number = build.attributes.version;
say(`Build ${number} is processed.`);
if (build.attributes.expired) throw new Error(`Build ${number} has expired.`);

// 2. Export compliance: the app says ITSAppUsesNonExemptEncryption = false in Info.plist; set it here too if missing.
if (build.attributes.usesNonExemptEncryption == null) {
  await asc(`/v1/builds/${build.id}`, "PATCH", { data: { type: "builds", id: build.id, attributes: { usesNonExemptEncryption: false } } });
  say("Export compliance: no non-exempt encryption (same as Info.plist).");
}

// 3. Emails off: "Automatically notify testers" unticked for this build, before it reaches any tester.
let detail = await emailsOff(found);
say("Automatic tester emails: off.");

// 4. "What to Test" (external builds need it): carry over the text of the newest earlier build in the group.
const locs = (await asc(`/v1/builds/${build.id}/betaBuildLocalizations?limit=50`)).data;
const mine = locs.find((l) => /^en/i.test(l.attributes.locale)) || locs[0];
if (!mine || !(mine.attributes.whatsNew || "").trim()) {
  let text = "";
  const earlier = (await asc(`/v1/builds?filter[app]=${app.id}&filter[betaGroups]=${group.id}&sort=-uploadedDate&limit=10`)).data
    .filter((b) => b.id !== build.id);
  for (const b of earlier) {
    const l = (await asc(`/v1/builds/${b.id}/betaBuildLocalizations?limit=50`)).data;
    const en = l.find((x) => /^en/i.test(x.attributes.locale)) || l[0];
    if (en && (en.attributes.whatsNew || "").trim()) { text = en.attributes.whatsNew; break; }
  }
  if (!text) text = DEFAULT_WHATS_NEW;
  if (mine) await asc(`/v1/betaBuildLocalizations/${mine.id}`, "PATCH", { data: { type: "betaBuildLocalizations", id: mine.id, attributes: { whatsNew: text } } });
  else await asc("/v1/betaBuildLocalizations", "POST", { data: { type: "betaBuildLocalizations", attributes: { locale: "en-US", whatsNew: text }, relationships: { build: { data: { type: "builds", id: build.id } } } } });
  say(`What to Test: ${text === DEFAULT_WHATS_NEW ? "short default text" : "carried over from the last build"}.`);
} else say("What to Test: already set.");

// 5. Put the build in the group (no change if it is already there).
await asc(`/v1/betaGroups/${group.id}/relationships/builds`, "POST", { data: [{ type: "builds", id: build.id }] }, [409]);
say(`In the group "${GROUP}": yes.`);

// 6. Beta App Review: needed before external testers get it (Apple often approves later builds of a version by itself).
detail = (await asc(`/v1/buildBetaDetails/${detail.id}`)).data;
let ext = detail.attributes.externalBuildState;
if (ext === "READY_FOR_BETA_SUBMISSION" || ext === "MISSING_EXPORT_COMPLIANCE") {
  // Apple can take a moment to take in the export compliance answer above: 422 means not yet, so it tries again.
  let r;
  for (let i = 0; i < 6; i++) {
    r = await asc("/v1/betaAppReviewSubmissions", "POST", { data: { type: "betaAppReviewSubmissions", relationships: { build: { data: { type: "builds", id: build.id } } } } }, [409, 422]);
    if (r.status !== 422) break;
    console.log(`Apple isn't ready for the review request yet (${r.text.slice(0, 160)}), trying again in 30 s.`);
    await sleep(30000);
  }
  if (r.status === 422) throw new Error(`Beta App Review submission refused: ${r.text.slice(0, 300)}`);
  say(DRY ? "Beta App Review: would submit." : r.status === 409 ? "Beta App Review: already submitted." : "Beta App Review: submitted.");
  if (!DRY) { await sleep(5000); ext = (await asc(`/v1/buildBetaDetails/${detail.id}`)).data.attributes.externalBuildState; }
}
say(`External state now: ${String(ext || "unknown").toLowerCase().replace(/_/g, " ")}.`);
if (ext === "BETA_REJECTED" || ext === "REJECTED") console.log(`::warning::Build ${number} was rejected by Beta App Review: see App Store Connect > TestFlight.`);

// 7. Only when asked: one email to the testers about this build.
if (NOTIFY) {
  if (ext !== "IN_BETA_TESTING" && ext !== "BETA_APPROVED") {
    say(`Email not sent: build ${number} isn't available to testers yet (${String(ext).toLowerCase()}). Run again with "notify" once Apple approves it.`);
  } else {
    const r = await asc("/v1/buildBetaNotifications", "POST", { data: { type: "buildBetaNotifications", relationships: { build: { data: { type: "builds", id: build.id } } } } }, [409]);
    say(r.status === 409 ? "Testers were already emailed about this build." : `Testers emailed about build ${number}.`);
  }
}
await summary();
console.log(DRY ? "Dry run: nothing was changed." : `::notice::Build ${number} is in TestFlight "${GROUP}" with emails off.`);
