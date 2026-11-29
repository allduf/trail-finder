// Picks the real phones for .github/workflows/real-phones.yml from Test Lab's list of real phones
// (gcloud firebase test android models list --filter=form=PHYSICAL --format=json): a Google Pixel, a Samsung and a
// phone from one other maker, each on its newest Android, so three different graphics chips are tried. DEVICES
// ("model:version,model:version") names them instead. Prints "args=--device model=..,version=.. ..." for $GITHUB_OUTPUT.
import { readFileSync } from "node:fs";

const named = (process.env.DEVICES || "").split(",").map((s) => s.trim()).filter(Boolean);
let picks;
if (named.length) {
  picks = named.map((s) => { const [model, version] = s.split(":"); return { id: model, v: version }; });
  const bad = picks.filter((p) => !p.id || !/^\d+$/.test(p.v || ""));
  if (bad.length) { console.error(`::error::Name each phone as model:version (for example oriole:33), not "${named.join(", ")}"`); process.exit(1); }
} else {
  const models = JSON.parse(readFileSync(process.argv[2], "utf8"));
  const high = (m, v) => { const p = (m.perVersionInfo || []).find((x) => String(x.versionId) === String(v)); return p && /high/i.test(p.deviceCapacity || "") ? 1 : 0; };
  const usable = models
    .filter((m) => m.form === "PHYSICAL" && (!m.formFactor || m.formFactor === "PHONE") && !(m.tags || []).some((t) => /deprecated|beta/i.test(t)))
    .map((m) => {
      const v = (m.supportedVersionIds || []).map(Number).filter((x) => x >= 29).sort((a, b) => b - a)[0];
      return v ? { id: m.id, v, maker: String(m.manufacturer || m.brand || ""), name: m.name || m.id, high: high(m, v) } : null;
    })
    .filter(Boolean)
    // Phones Test Lab has many of first (shorter wait), then the newest Android.
    .sort((a, b) => b.high - a.high || b.v - a.v);
  const by = (re, not) => usable.find((m) => (re ? re.test(m.maker) : true) && !(not && not.test(m.maker)));
  picks = [by(/google/i), by(/samsung/i), by(null, /google|samsung/i)].filter(Boolean);
  for (const m of usable) if (picks.length < 3 && !picks.includes(m)) picks.push(m);
}
console.error("Phones: " + picks.map((p) => `${p.name || p.id} (${p.maker || "?"}) Android API ${p.v}`).join("; "));
console.log("args=" + picks.map((p) => `--device model=${p.id},version=${p.v},orientation=portrait`).join(" "));
