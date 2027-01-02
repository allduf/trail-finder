// Snow depth for the days ahead, without the jump where the weather service changes model (MTB bug hunt 2027-01-01).
// Open-Meteo's hourly snow depth is one model for about two days (Environment Canada's 2.5 km model here), then a
// coarser one whose square has another height. Over the three or four hours where it changes from one to the other the
// depth slides to the second model's: at Sproatt (1,420 m, Whistler) it went from 176 cm to 23 cm in four hours at
// -4°C, and at Squamish (190 m) from 0 to 19 cm at +4°C. The trail cards add the model's change from now to the snow
// Environment Canada's analysis has now, so a snowed-in trail read "Likely snow-free from about Monday", its Monday
// cell a Loam number, and Where to ride today "likely prime Monday".
// tfSnowSeam(h, now): h's hourly snow depths (m) with those slides taken out from the hour `now` on. Hours before it
// are as given, so "now" keeps its value. A step is not the weather's when the depth
//   - falls more than 2.5 cm in an hour (rain on snow melts and packs it slower than that), or
//   - rises more than 0.5 cm in an hour on ground whose surface is 2°C or warmer (h.soil_temperature_0cm).
// Later hours keep their own changes on top of the level before the slide. Only series with a reading every 3 hours or
// closer are touched. Still an estimate, and it can only keep snow longer or leave out snow on warm ground.
// Used by the page (index.html snowAt) and the data jobs (scripts/build-loam-now.mjs, scripts/push-loam.mjs).
(function (root) {
  "use strict";
  var FALL = 0.025, RISE = 0.005, WARM = 2, STEP_H = 3;
  var done = typeof WeakMap === "function" ? new WeakMap() : null;
  function snowSeam(h, now) {
    var sd = h && h.snow_depth;
    if (!Array.isArray(sd) || !Array.isArray(h.time) || !(now >= 0) || now >= sd.length - 1) return sd;
    var kept = done && done.get(sd);
    if (kept && kept.now === now) return kept.out;
    var st = Array.isArray(h.soil_temperature_0cm) ? h.soil_temperature_0cm : [], out = sd.slice(0, now + 1), level = sd[now], changed = false;
    for (var i = now + 1; i < sd.length; i++) {
      var v = sd[i], was = sd[i - 1];
      if (v == null || was == null || level == null) { out.push(v); if (v != null) level = v; continue; }
      var hours = (Date.parse(h.time[i] + "Z") - Date.parse(h.time[i - 1] + "Z")) / 3600000, d = v - was;
      if (hours > 0 && hours <= STEP_H && (d / hours < -FALL || (d / hours > RISE && st[i] != null && st[i] >= WARM))) changed = true;
      else level = Math.max(0, level + d);
      out.push(Math.round(level * 1000) / 1000);
    }
    if (!changed) out = sd;
    if (done) done.set(sd, { now: now, out: out });
    return out;
  }
  if (typeof module !== "undefined" && module.exports) { module.exports = snowSeam; return; }
  root.tfSnowSeam = snowSeam;
})(typeof self !== "undefined" ? self : this);
