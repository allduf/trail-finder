// The last forecast, kept on the phone for when there is no signal (wxcheck.js). Japan trip rehearsal 2026-12-23: with no
// signal at Niseko the maps, lifts and avalanche card all worked, and the Skiing today card and the weather cards had
// nothing at all, though they had read the forecast an hour before. Run by phone-test.mjs (wxSavedCheck) on the app's
// own page with a stand-in weather service. Fails when a card shows no weather with no signal after having read it, shows
// a kept forecast without its read time, shows one that no longer covers today or is over 3 days old, or waits for a slow
// answer more than about 2 seconds with a kept one on the phone; and when planning or alarms (no "saved") get one.

// In the page. wxOff, wxSlow: the stand-in's switches (window functions the test gives).
export async function wxSavedProbe() {
  const bad = [], X = window.tfWx, wait = (ms) => new Promise((r) => setTimeout(r, ms)), real = Date.now, H = 3600000;
  const url = (la, lo, ele) => `https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}${ele ? `&elevation=${ele}` : ""}&daily=temperature_2m_max&hourly=temperature_2m&current=temperature_2m&past_days=2&forecast_days=4&timezone=auto`;
  const get = (u, o) => X.getChecked(u, 15000, o).catch((e) => ({ err: String(e) })), S = { saved: true };
  const say = (ok, what) => { if (!ok) bad.push(what); };
  await window.__wx("on");
  const first = await get(url("42.862", "140.690"), S);
  say(first.daily && !first.check.saved, "a normal answer is marked as kept from before");
  await wait(400);
  await window.__wx("off");
  const kept = await get(url("42.870", "140.700"), S);   // about 1 km away
  say(kept.check && kept.check.saved && Math.abs(kept.check.saved.at - real()) < 60000, `no signal: no kept forecast 1 km from where it was read (${kept.err || "no read time"})`);
  say(/Saved forecast, read/.test(X.noteHtml(kept)), "a kept forecast's note doesn't say it is one");
  say((await get(url("42.870", "140.700"))).err, "a caller that didn't ask for a kept forecast (planning, alarms) was given one");
  say((await get(url("43.4", "142.4"), S)).err, "a forecast kept 150 km away was shown");
  say((await get(url("42.862", "140.690", 1300), S)).err, "a forecast for the ground was shown as one up high");
  // Two days later: its first day is still two days before today, and "now" is that day's hour.
  const at = async (h) => { Date.now = () => real() + h * H; try { return await get(url("42.862", "140.690"), S); } finally { Date.now = real; } };
  const two = await at(48), off = (first.utc_offset_seconds || 0) * 1000, day = (h) => new Date(real() + h * H + off).toISOString();
  say(two.daily && two.daily.time[0] === day(0).slice(0, 10) && two.daily.time.length === 4, `two days later the days weren't moved on (${two.daily ? two.daily.time.join(" ") : two.err})`);
  say(two.current && two.current.time.slice(0, 13) === day(48).slice(0, 13) && two.daily.temperature_2m_max.length === 4, "two days later the kept forecast still gave the old hour as now");
  say((await at(80)).err, "a forecast over 3 days old was shown");
  // A call that reads only the next 13 hours, 20 hours later: its last hour isn't "now" (review 2026-12-23).
  const short = "https://api.open-meteo.com/v1/forecast?latitude=42.862&longitude=140.690&hourly=wind_speed_10m&current=wind_speed_10m&forecast_hours=13&timezone=auto";
  await window.__wx("on"); await get(short, S); await wait(400); await window.__wx("off");
  Date.now = () => real() + 20 * H;
  try { say((await get(short, S)).err, "a forecast whose hours ran out gave its last hour as now"); } finally { Date.now = real; }
  // A weak signal: the kept one within about 2 seconds, then the new one when it comes in.
  await window.__wx("slow");
  // The app's 2 second wait next to one of our own: a busy test machine runs both late (PR 1486: 3,015 ms, 2026-12-24).
  const t0 = performance.now(), own = wait(2000).then(() => performance.now() - t0);
  const weak = await get(url("42.862", "140.690"), S), ms = Math.round(performance.now() - t0), late = Math.max(0, (await own) - 2000);
  say(weak.check && weak.check.saved && ms - late < 3000, `weak signal: ${weak.check && weak.check.saved ? "" : "no kept forecast "}after ${ms} ms`);
  const came = await new Promise((r) => { if (X.whenLate) X.whenLate(weak, () => r(true)); setTimeout(() => r(false), 6000); });
  say(came, "weak signal: the new forecast came in and the card wasn't told");
  await window.__wx("off");
  const again = came ? await get(url("42.862", "140.690"), S) : {};
  say(!came || (again.check && !again.check.saved), "weak signal: the card drew the kept forecast again, not the new one");
  // The phone's storage hanging (review 2026-12-23): the card still gets the new answer, or its error.
  await window.__wx("slow");
  const ga = IDBIndex.prototype.getAll;
  IDBIndex.prototype.getAll = () => ({});
  const hung = await Promise.race([get(url("42.90", "140.75"), S), wait(6000)]);
  IDBIndex.prototype.getAll = ga;
  say(hung && hung.daily, "with the phone's storage hanging, the card waits forever");
  await window.__wx("on");
  return bad;
}
