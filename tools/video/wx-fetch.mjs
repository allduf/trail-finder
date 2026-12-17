// Film helper (runs on GitHub, where Open-Meteo answers): fetches the weather answers a video's filming asks for and
// saves each as <sha1 of the address>.json for film.mjs (WX_DIR).
//   node tools/video/wx-fetch.mjs <addresses file> <clock, ISO with offset> <out dir>
// When the video's clock is a past day, each answer is that day's real recorded forecast (Open-Meteo's historical
// forecast and marine archives), laid out the way the app's own question expects: the same hours around the clock,
// and "current" read from the hour the clock is in.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";

const [, , list, clockIso, out] = process.argv;
mkdirSync(out, { recursive: true });
const clock = new Date(clockIso), past = Date.now() - clock.getTime() > 2 * 86400e3;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(u) {
  for (let i = 0; i < 5; i++) { const r = await fetch(u); if (r.ok) return r.json(); console.log(r.status, u.slice(0, 120)); await sleep(3000 * (i + 1)); }
  throw new Error("failed " + u);
}
const day = (d) => d.toISOString().slice(0, 10);

for (const u of [...new Set(readFileSync(list, "utf8").split("\n").map((s) => s.trim()).filter(Boolean))]) {
  const key = createHash("sha1").update(u).digest("hex");
  let body;
  if (!past) body = await get(u);
  else {
    const url = new URL(u), q = url.searchParams;
    if (url.hostname === "api.open-meteo.com") url.hostname = "historical-forecast-api.open-meteo.com";
    const before = +(q.get("past_days") || 0), days = +(q.get("forecast_days") || 7);
    // the local day of the clock, at the place (Open-Meteo answers in local time with timezone=auto)
    const offsetMin = -(clockIso.match(/([+-])(\d\d):(\d\d)$/) ? (RegExp.$1 === "-" ? -1 : 1) * (+RegExp.$2 * 60 + +RegExp.$3) : 0);
    const local = new Date(clock.getTime() - offsetMin * 60e3), today = new Date(day(local) + "T00:00:00Z");
    const cur = (q.get("current") || "").split(",").filter(Boolean);
    const hourly = new Set((q.get("hourly") || "").split(",").filter(Boolean)); cur.forEach((v) => hourly.add(v));
    q.delete("past_days"); q.delete("forecast_days"); q.delete("current");
    q.set("hourly", [...hourly].join(","));
    q.set("start_date", day(new Date(today.getTime() - before * 86400e3)));
    q.set("end_date", day(new Date(today.getTime() + (days - 1) * 86400e3)));
    body = await get(url.toString());
    if (cur.length) {
      const hour = local.toISOString().slice(0, 13) + ":00", i = body.hourly.time.indexOf(hour);
      if (i < 0) throw new Error(`no hour ${hour} in ${url}`);
      body.current = { time: hour, interval: 900 }; body.current_units = { time: "iso8601", interval: "seconds" };
      for (const v of cur) for (const k of Object.keys(body.hourly)) if (k === v || k.startsWith(v + "_")) {
        body.current[k] = body.hourly[k][i]; body.current_units[k] = body.hourly_units[k];
      }
      // hourly keeps only what the app asked for
      const asked = new Set((new URL(u).searchParams.get("hourly") || "").split(",").filter(Boolean));
      for (const k of Object.keys(body.hourly)) if (k !== "time" && ![...asked].some((v) => k === v || k.startsWith(v + "_"))) { delete body.hourly[k]; delete body.hourly_units[k]; }
      if (!asked.size) { delete body.hourly; delete body.hourly_units; }
    }
  }
  writeFileSync(`${out}/${key}.json`, JSON.stringify(body));
  console.log("ok", key, u.slice(0, 100));
  await sleep(700);
}
