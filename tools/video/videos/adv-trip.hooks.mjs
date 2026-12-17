// Steps only the ADV trip video needs: a group ride with two SIMULATED riders coming along Carpenter Lake Road.
// The app asks the server where the group is (live_get); while filming, the answer is made up here, moving the riders a
// little each frame. The video captions them "Simulated riders for this video" (never real people's places).
const MEM = 36000;   // you: 36 km from Lillooet along the road
const riders = [{ id: "simsam000001", name: "Sam", m0: MEM - 2600, v: 1.6 }, { id: "simjo0000001", name: "Jo", m0: MEM - 4300, v: 2.5 }];
let step = 0, road = null;

function dec(s) { let i = 0, la = 0, lo = 0; const o = []; while (i < s.length) { for (const k of [0, 1]) { let sh = 0, res = 0, b; do { b = s.charCodeAt(i++) - 63; res |= (b & 31) << sh; sh += 5; } while (b >= 32); const d = res & 1 ? ~(res >> 1) : res >> 1; if (k) lo += d; else la += d; } o.push([la / 1e6, lo / 1e6]); } return o; }
function at(m) {   // the place m metres along the road
  const { line, cum } = road; let i = cum.findIndex((c) => c >= m); if (i <= 0) return line[Math.max(0, i)];
  const u = (m - cum[i - 1]) / (cum[i] - cum[i - 1]); return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * u, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * u];
}
const place = (r) => at(Math.min(MEM - 120, r.m0 + r.v * step * 10));
function rows() {
  const now = Date.now();
  return riders.map((r) => {
    const [lat, lon] = place(r), m = Math.min(MEM - 120, r.m0 + r.v * step * 10), track = [];
    for (let k = 6; k >= 1; k--) { const q = at(Math.max(0, m - k * 150)); track.push([q[0], q[1], Math.floor(now / 1000) - k * 20]); }
    return { id: r.id, name: r.name, sport: "moto", lat, lon, acc: 8, speed: 12, due: null, until: new Date(now + 3600e3).toISOString(), track, updated_at: new Date(now - 5000).toISOString(), battery: r.name === "Sam" ? 64 : 81 };
  });
}

export async function setup({ ctx }) {
  const mr = await (await fetch("https://trailfinderapp.ca/data/moto-routes.json")).json();
  const line = dec(mr.routes.find((r) => r.id === "bc-carpenter-lake").line), cum = [0];
  for (let i = 1; i < line.length; i++) { const [a, b] = line[i - 1], [c, d] = line[i]; cum.push(cum[i - 1] + Math.hypot((d - b) * Math.cos((a * Math.PI) / 180) * 111320, (c - a) * 110540)); }
  road = { line, cum };
  await ctx.route(/\/rest\/v1\/rpc\/live_get/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(rows()) }));
  await ctx.route(/\/rest\/v1\/rpc\/live_(put|stop)/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: "true" }));
  await ctx.addInitScript(() => { const st = window.setTimeout; window.setTimeout = (f, d, ...a) => st(f, (d === 15000 || d === 30000) && /live\.js/.test(new Error().stack) ? 300 : d, ...a); });   // only the group ride's polls (live.js) run every 0.3 s while filming
}

export const actions = {
  // Start the group ride off camera, then show the map with you and the two riders coming up the road.
  async groupMap(api) {
    const { ev, sleep, snap } = api;
    await ev(() => { const i = document.querySelector("#lvName"); if (i) { i.value = "Me"; i.dispatchEvent(new Event("input", { bubbles: true })); } });
    await ev(() => { const b = document.querySelector("dialog[open] [data-a=start]"); b && b.click(); }); await sleep(3000);
    await ev(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close())); await sleep(800);
    await ev(() => document.querySelector("#tabbar [data-nav=map]").click()); await sleep(1500);
    await ev(() => window.tfSnapTo && window.tfSnapTo("peek")); await sleep(800);
    await ev(([a, o]) => window.tfLeaflet.setView([a, o], 13.4, { animate: false }), at(MEM - 1800)); await sleep(7000);
    await snap();
  },
  // The riders move along the road: a frame every step, with rings following them.
  async ridersMove(api, a) {
    const { pt, snap, sleep } = api;
    for (const r of riders) await api.ring({ ring: place(r), id: r.name, r: 24, sec: a.ringSec || 2 });
    for (let i = 0; i < (a.frames || 60); i++) {
      step++; await sleep(900); await snap();
      for (const r of riders) { const q = await pt(place(r)); if (Array.isArray(q)) api.ringTrack(r.name, q[0], q[1]); }
    }
  },
};
