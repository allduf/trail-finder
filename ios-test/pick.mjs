// Picks the real iPhone for .github/workflows/real-iphone.yml from Test Lab's list
// (gcloud firebase test ios models list --format=json): the iPhone closest to alex's (an iPhone 15 Pro Max), else the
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
  const usable = models
    .filter((m) => /^iphone/i.test(m.id) && !(m.tags || []).some((t) => /deprecated|beta/i.test(t)) && (m.supportedVersionIds || []).length)
    .map((m) => ({ id: m.id, name: m.name || m.id, v: [...m.supportedVersionIds].sort((a, b) => num(b) - num(a))[0], r: rank(m.id) }))
    .sort((a, b) => b.r - a.r);
  pick = usable[0];
  console.error("iPhones Test Lab has: " + usable.map((m) => `${m.name} (${m.id}) iOS ${m.v}`).join("; "));
  if (!pick) { console.error("::error::Test Lab listed no iPhone"); process.exit(1); }
}
console.error(`Picked: ${pick.name} (${pick.id}) iOS ${pick.v}`);
console.log(`args=--device model=${pick.id},version=${pick.v},orientation=portrait`);
console.log(`name=${pick.name} iOS ${pick.v}`);
