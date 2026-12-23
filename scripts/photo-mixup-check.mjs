// Does the online check of photo find credit the right trail when a rider's picture matches? (run by the "Photo find accuracy"
// workflow with mode "mixup"; needs SUPABASE_SECRET_KEY.) Found 2026-12-23 in 410 past test pictures: when the check was sure of a
// wrong trail, it was very often the trail whose picture came right after the right one in what the AI is shown.
// Each test picture is compared with other riders' pictures of a few trails in its area, the right trail's among them, in
// three orders: another trail follows the right one, a different trail follows it, or it comes last. Mixed-up labels show as
// the wrong answer moving with whatever follows. Prints match ids and scores only (this repository is public).
// Optional: FN (the function to ask, smooth-worker), ROUNDS (1).
const URL_ = process.env.SUPABASE_URL || "https://fohdmserpbkurcvcrbbb.supabase.co", KEY = process.env.SUPABASE_SECRET_KEY;
if (!KEY) { console.log("No SUPABASE_SECRET_KEY secret: nothing to test."); process.exit(0); }
const FN = process.env.FN || "smooth-worker", ROUNDS = +(process.env.ROUNDS || 1);
const headers = { apikey: KEY, ...(KEY.startsWith("sb_") ? {} : { Authorization: `Bearer ${KEY}` }) };
const get = async (p) => { const r = await fetch(URL_ + p, { headers }); if (!r.ok) throw new Error(`HTTP ${r.status} ${p.split("?")[0]}`); return r; };
const bits = (a, b) => { let n = 0; for (let i = 0; i < 16; i++) { let x = parseInt(a[i], 16) ^ parseInt(b[i], 16); while (x) { n += x & 1; x >>= 1; } } return n; };
const REELS = new Set(["instagram", "facebook", "youtube", "tiktok"]);

const rows = await (await get("/rest/v1/trail_matches?select=id,trail_name,lat,lon,photo,hash:details->>hash,src:details->>from&photo=not.is.null&order=created_at.desc&limit=500")).json();
const km = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(a.lat * Math.PI / 180)) * 111.2;
const mine = [];
for (const r of rows) if (!REELS.has(r.src) && r.hash && !mine.some((x) => x.trail_name === r.trail_name)) mine.push(r);
const tally = {};
for (const c of mine) {
  const skip = [c.id, ...rows.filter((r) => r.id !== c.id && r.hash && bits(r.hash, c.hash) <= 10).map((r) => r.id)];
  // The first picture of each trail, in the order the function puts them before the AI (newest first).
  const refs = [];
  for (const r of rows) if (!skip.includes(r.id) && km(r, c) < 25 && !refs.some((x) => x.trail_name === r.trail_name)) refs.push(r);
  const at = refs.findIndex((r) => r.trail_name === c.trail_name);
  if (at < 0) continue;
  const before = refs.slice(0, at), after = refs.slice(at + 1), me = refs[at];
  const orders = { next: after.length >= 1 && [...before.slice(-2), me, ...after.slice(0, 2)], other: after.length >= 2 && [...before.slice(-2), me, ...after.slice(1, 3)], last: before.length >= 2 && [...before.slice(-4), me] };
  const picture = Buffer.from(await (await get("/storage/v1/object/trail-match-photos/" + c.photo.split("/").map(encodeURIComponent).join("/"))).arrayBuffer()).toString("base64");
  for (const [name, list] of Object.entries(orders)) for (let k = 0; list && k < ROUNDS; k++) {
    // The list the AI reads is the other way round, so its order can't be what points to a trail.
    const r = await fetch(`${URL_}/functions/v1/${FN}`, { method: "POST", headers: { ...headers, "content-type": "application/json", origin: "http://localhost" },
      body: JSON.stringify({ mode: "compare", images: [picture], woods: true, skip, trails: [...list].reverse().map((t) => ({ name: t.trail_name, area: "", kind: "Trail", c: null })) }) }).catch(() => null);
    const j = r && await r.json().catch(() => null);
    if (!j || !j.ranks) { console.log(`${c.id} ${name}: no answer (${r ? r.status : "network"} ${j && (j.error || j.why) || ""})`); continue; }
    const pos = list.indexOf(me), fit = list.map((t) => { const x = j.ranks.find((q) => q.trail === t.trail_name); return x ? [x.fit, !!x.proof, !!x.confirmed] : [0, false, false]; });
    const best = Math.max(...fit.map((f) => f[0])), top = fit.map((f, i) => (f[0] === best ? i - pos : null)).filter((x) => x != null);
    const say = best <= 0.6 ? "unsure" : top.includes(0) ? (top.length > 1 ? "tie" : "right") : "off " + top.map((x) => (x > 0 ? "+" : "") + x).join(",");
    (tally[name] ||= {})[say] = (tally[name][say] || 0) + 1;
    console.log(`${c.id} ${name}: ${say}  [${list.map((t, i) => `${i === pos ? "*" : ""}${t.id} ${fit[i][0]}${fit[i][1] ? "p" : ""}`).join(", ")}] ${j.model} ${Math.round(j.ms / 1000)} s, ${j.photos} photos`);
    await new Promise((ok) => setTimeout(ok, 6000));
  }
}
console.log(JSON.stringify(tally, null, 1));
