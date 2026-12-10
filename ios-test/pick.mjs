// Picks the real iPhone for .github/workflows/real-iphone.yml from Test Lab's list
// (gcloud firebase test ios models list --format=json, and versions list for the Xcode each iOS runs tests with): the iPhone closest to alex's (an iPhone 15 Pro Max), else the
// newest iPhone Test Lab has, on its newest iOS. DEVICE ("model:version") names one instead.
// Prints "args=--device model=..,version=.." and "name=..." for $GITHUB_OUTPUT.
import { readFileSync } from "node:fs";

const named = (process.env.DEVICE || "").trim();
let pick;
if (named) {
  const [id, v] = named.split(":");
  if (!id || !v) { console.error(`::error::Name the iPhone as model:version (for example iphone15pro:18.0), not "${named}"`); process.exit(1); }
  pick = { id, v, name: id };
} else {
  const models = JSON.parse(readFileSync(process.argv[2], "utf8"));
  const num = (v) => String(v).split(".").map(Number).reduce((a, x, i) => a + x / 100 ** i, 0);
  // alex's iPhone first, then the most recent: the number in the id, a Pro Max over a Pro over the others.
  const rank = (id) => {
    const m = id.match(/^iphone(\d+)/i);
    return (/^iphone15promax$/i.test(id) ? 1000 : /^iphone15pro$/i.test(id) ? 900 : 0) + (m ? +m[1] * 10 : 0) + (/promax/i.test(id) ? 2 : /pro/i.test(id) ? 1 : 0);
  };
  // Tags name versions ("deprecated=16.6", "beta=18.2"): only those versions are left out; a tag with no version, the model.
  const off = (m) => (m.tags || []).filter((t) => /deprecated|beta/i.test(t)).map((t) => (t.split("=")[1] || "*").trim());
  // Test Lab runs the test with an Xcode it has for that iOS (gcloud firebase test ios versions list): only iOS versions
  // with an Xcode of the same major version as the one the test was built with (XCODE) are tried (2026-12-10: a test
  // built with Xcode 26 "failed to run" on iOS 18.3).
  const vers = process.argv[3] ? JSON.parse(readFileSync(process.argv[3], "utf8")) : [];
  const want = String(process.env.XCODE || "");
  const xcodeFor = (v) => {
    const e = vers.find((x) => String(x.id) === String(v));
    if (!want || !e) return want ? null : "";
    const ids = (e.supportedXcodeVersionIds || []).map(String);
    return ids.includes(want) ? want : ids.filter((x) => x.split(".")[0] === want.split(".")[0]).sort((a, b) => num(b) - num(a))[0] || null;
  };
  const usable = models
    .filter((m) => /^iphone/i.test(m.id))
    .map((m) => {
      const o = off(m), vs = o.includes("*") ? [] : (m.supportedVersionIds || []).filter((v) => !o.includes(String(v)) && xcodeFor(v) !== null);
      const v = vs.sort((a, b) => num(b) - num(a))[0];
      return { id: m.id, name: m.name || m.id, v, x: v ? xcodeFor(v) : "", r: rank(m.id) };
    })
    .filter((m) => m.v)
    .sort((a, b) => b.r - a.r);
  pick = usable[0];
  console.error("iPhones Test Lab has: " + usable.map((m) => `${m.name} (${m.id}) iOS ${m.v}`).join("; "));
  if (!pick) {
    console.error(`::error::Test Lab has no iPhone whose iOS runs tests built with Xcode ${want || "?"}. Its iOS versions and their Xcode: ` +
      vers.map((x) => `${x.id}: ${(x.supportedXcodeVersionIds || []).join(" ")}`).join("; "));
    process.exit(1);
  }
}
console.error(`Picked: ${pick.name} (${pick.id}) iOS ${pick.v}${pick.x ? `, run with Xcode ${pick.x}` : ""}`);
console.log(`args=--device model=${pick.id},version=${pick.v},orientation=portrait${pick.x ? ` --xcode-version ${pick.x}` : ""}`);
console.log(`name=${pick.name} iOS ${pick.v}`);
