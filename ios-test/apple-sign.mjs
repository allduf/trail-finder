// A real Apple signature for the Real iPhone test (alex 2026-12-11 chose "Sign with your Apple account": Test Lab refused
// the unsigned and ad-hoc builds 7 times with "Failed to sign the iOS application or test bundle").
// Uses the App Store Connect key already in GitHub (the same one the iPhone app build uses) to make, for this run only,
// an Apple Development certificate and a development profile for the app with alex's registered iPhones, and removes
// both again at the end (clean), so nothing piles up on the account.
//   node apple-sign.mjs make <AuthKey.p8> <csr.pem> <outdir>   writes cert.cer, app.mobileprovision, ids.json
//   node apple-sign.mjs clean <AuthKey.p8> <outdir>            revokes the certificate, deletes the profile
// Env: ASC_KEY_ID, ASC_ISSUER_ID. Prints ::warning:: and exits 2 when the account has no registered iPhone yet.
import { createPrivateKey, sign } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const [cmd, keyPath, a3, a4] = process.argv.slice(2);
const API = "https://api.appstoreconnect.apple.com/v1";
const APP = "com.allduf.trailfinder";
const MARK = "Trail Finder Real iPhone test";

function token() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "ES256", kid: process.env.ASC_KEY_ID, typ: "JWT" });
  const body = b64({ iss: process.env.ASC_ISSUER_ID, iat: now, exp: now + 900, aud: "appstoreconnect-v1" });
  const sig = sign("sha256", Buffer.from(`${head}.${body}`), { key: createPrivateKey(readFileSync(keyPath)), dsaEncoding: "ieee-p1363" }).toString("base64url");
  return `${head}.${body}.${sig}`;
}
const auth = { Authorization: `Bearer ${token()}`, "Content-Type": "application/json" };
async function api(path, opt = {}) {
  const r = await fetch(API + path, { headers: auth, ...opt });
  const j = r.status === 204 ? {} : await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = (j.errors || [])[0] || {};
    throw new Error(`${opt.method || "GET"} ${path}: ${r.status} ${e.title || ""} ${e.detail || ""}`.trim());
  }
  return j;
}

if (cmd === "make") {
  const [csrPath, out] = [a3, a4];
  // What the account has, for the log (no names or device IDs printed: the repository is public).
  const devices = (await api("/devices?filter[platform]=IOS&filter[status]=ENABLED&limit=200")).data || [];
  const iphones = devices.filter((d) => /IPHONE/i.test(d.attributes?.deviceClass || ""));
  const certs = (await api("/certificates?limit=200")).data || [];
  console.log(`Apple account: ${iphones.length} registered iPhone(s), ${devices.length} device(s) in all, ${certs.length} certificate(s) (${[...new Set(certs.map((c) => c.attributes?.certificateType))].join(", ") || "none"}).`);
  // Left over from a run that stopped before its clean step: ours carry MARK in their name.
  for (const c of certs.filter((c) => String(c.attributes?.name || "").includes(MARK) || String(c.attributes?.displayName || "").includes(MARK))) {
    await api(`/certificates/${c.id}`, { method: "DELETE" }).then(() => console.log("Revoked a test certificate left by an earlier run.")).catch((e) => console.log(`::warning::${e.message}`));
  }
  for (const p of ((await api(`/profiles?filter[name]=${encodeURIComponent(MARK)}&limit=200`)).data || [])) {
    await api(`/profiles/${p.id}`, { method: "DELETE" }).catch(() => {});
  }
  if (!devices.length) {
    console.log("::warning::The Apple account has no registered iPhone, and a development profile needs one: the test goes to Test Lab unsigned. Register an iPhone (its UDID) under Devices on developer.apple.com.");
    process.exit(2);
  }
  const csr = readFileSync(csrPath, "utf8").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const cert = await api("/certificates", { method: "POST", body: JSON.stringify({ data: { type: "certificates", attributes: { certificateType: "DEVELOPMENT", csrContent: csr } } }) });
  const ids = { cert: cert.data.id };
  writeFileSync(`${out}/ids.json`, JSON.stringify(ids));
  writeFileSync(`${out}/cert.cer`, Buffer.from(cert.data.attributes.certificateContent, "base64"));
  const bid = ((await api(`/bundleIds?filter[identifier]=${APP}`)).data || []).find((b) => b.attributes?.identifier === APP);
  if (!bid) throw new Error(`No bundle ID ${APP} on the account`);
  const prof = await api("/profiles", {
    method: "POST",
    body: JSON.stringify({ data: { type: "profiles", attributes: { name: `${MARK} ${process.env.GITHUB_RUN_ID || Date.now()}`, profileType: "IOS_APP_DEVELOPMENT" },
      relationships: { bundleId: { data: { type: "bundleIds", id: bid.id } }, certificates: { data: [{ type: "certificates", id: ids.cert }] }, devices: { data: devices.map((d) => ({ type: "devices", id: d.id })) } } } }),
  });
  ids.profile = prof.data.id;
  writeFileSync(`${out}/ids.json`, JSON.stringify(ids));
  writeFileSync(`${out}/app.mobileprovision`, Buffer.from(prof.data.attributes.profileContent, "base64"));
  console.log("Made a development certificate and profile for this run.");
} else if (cmd === "clean") {
  const f = `${a3}/ids.json`;
  if (!existsSync(f)) process.exit(0);
  const ids = JSON.parse(readFileSync(f, "utf8"));
  if (ids.profile) await api(`/profiles/${ids.profile}`, { method: "DELETE" }).then(() => console.log("Deleted this run's profile.")).catch((e) => console.log(`::warning::${e.message}`));
  if (ids.cert) await api(`/certificates/${ids.cert}`, { method: "DELETE" }).then(() => console.log("Revoked this run's certificate.")).catch((e) => console.log(`::warning::${e.message}`));
} else {
  console.error("usage: apple-sign.mjs make|clean ...");
  process.exit(1);
}
