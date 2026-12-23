// How well the online check of photo find (the which-trail function's "compare") picks the right trail out of riders'
// pictures (run by the "Photo find accuracy" workflow with mode "compare"; needs SUPABASE_SECRET_KEY). The accuracy test
// runs the whole search; this asks only the check, so a change to what it's given can be measured on its own.
// Each test picture is compared with one other rider's picture of each trail around it, the nearest ones: "with" the right
// trail among them (only when another picture of it exists), and "without" it (any sure answer is wrong).
// Measured 2026-12-23: with 5 trails and nothing but riders' pictures the right one won 15 of 18 times; the app was sending
// up to 14 photos at once, online ones too, and got about half.
// Prints match ids and scores only (this repository is public).
// Optional: SIZE (trails a call, 14 at most, default "5,8"), PART ("1/2": a share of the pictures, as each address gets 20 checks a day).
const URL_ = process.env.SUPABASE_URL || "https://fohdmserpbkurcvcrbbb.supabase.co", KEY = process.env.SUPABASE_SECRET_KEY;
if (!KEY) { console.log("No SUPABASE_SECRET_KEY secret: nothing to test."); process.exit(0); }
const FN = process.env.FN || "smooth-worker";
const SIZES = (process.env.SIZE || "5,8").split(",").map(Number), [part, parts] = (process.env.PART || "1/1").split("/").map(Number);
const headers = { apikey: KEY, ...(KEY.startsWith("sb_") ? {} : { Authorization: `Bearer ${KEY}` }) };
const get = async (p) => { const r = await fetch(URL_ + p, { headers }); if (!r.ok) throw new Error(`HTTP ${r.status} ${p.split("?")[0]}`); return r; };
const bits = (a, b) => { let n = 0; for (let i = 0; i < 16; i++) { let x = parseInt(a[i], 16) ^ parseInt(b[i], 16); while (x) { n += x & 1; x >>= 1; } } return n; };
const REELS = new Set(["instagram", "facebook", "youtube", "tiktok"]);

const rows = await (await get("/rest/v1/trail_matches?select=id,trail_name,lat,lon,photo,hash:details->>hash,src:details->>from&photo=not.is.null&order=created_at.desc&limit=500")).json();
const km = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(a.lat * Math.PI / 180)) * 111.2;
const mine = [];
for (const r of rows) if (!REELS.has(r.src) && r.hash && !mine.some((x) => x.trail_name === r.trail_name)) mine.push(r);
const tally = {};
for (const [n, c] of mine.entries()) {
  if (n % parts !== part - 1) continue;
  const skip = [c.id, ...rows.filter((r) => r.id !== c.id && r.hash && bits(r.hash, c.hash) <= 10).map((r) => r.id)];
  // The first picture of each trail, in the order the function puts them before the AI (newest first).
  const refs = [];
  for (const r of rows) if (!skip.includes(r.id) && km(r, c) < 25 && !refs.some((x) => x.trail_name === r.trail_name)) refs.push(r);
  const me = refs.find((r) => r.trail_name === c.trail_name), others = refs.filter((r) => r !== me).sort((a, b) => km(a, c) - km(b, c));
  const tries = SIZES.flatMap((k) => [me && ["with " + k, others.slice(0, k - 1).toSpliced(c.id % k, 0, me)], ["without " + k, others.slice(0, k)]]).filter((t) => t && t[1].length > 1);
  const picture = Buffer.from(await (await get("/storage/v1/object/trail-match-photos/" + c.photo.split("/").map(encodeURIComponent).join("/"))).arrayBuffer()).toString("base64");
  for (const [name, list] of tries) {
    const r = await fetch(`${URL_}/functions/v1/${FN}`, { method: "POST", headers: { ...headers, "content-type": "application/json", origin: "http://localhost" },
      body: JSON.stringify({ mode: "compare", images: [picture], woods: true, skip, trails: list.map((t) => ({ name: t.trail_name, area: "", kind: "Trail", c: null })) }) }).catch(() => null);
    const j = r && await r.json().catch(() => null);
    if (!j || !j.ranks) { console.log(`${c.id} ${name}: no answer (${r ? r.status : "network"} ${j && (j.error || j.why) || ""})`); continue; }
    const fit = list.map((t) => { const x = j.ranks.find((q) => q.trail === t.trail_name); return [t, x ? x.fit : 0, x]; }).sort((a, b) => b[1] - a[1]);
    const [top, second] = fit, say = top[1] <= 0.6 ? "unsure" : second && second[1] === top[1] ? "tie" : top[0] === me ? "right" : "wrong";
    (tally[name] ||= {})[say] = (tally[name][say] || 0) + 1;
    console.log(`${c.id} ${name}: ${say}  [${fit.map(([t, f, x]) => `${t === me ? "*" : ""}${t.id} ${f}${x && x.seen > 0.6 ? " photo " + x.seen : ""}${x && x.again != null ? " again " + x.again : ""}`).join(", ")}] ${j.model} ${Math.round(j.ms / 1000)} s, ${j.photos} photos`);
    await new Promise((ok) => setTimeout(ok, 6000));
  }
}
console.log("tally " + JSON.stringify(tally));
