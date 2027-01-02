// Snow depth for the days ahead, without the jump where the weather service changes model (MTB bug hunt 2027-01-01).
// Open-Meteo's hourly snow depth is one model for about two days (Environment Canada's 2.5 km model here), then a
// coarser one whose square has another height. Over the three or four hours where it changes from one to the other the
// depth slides to the second model's: at Sproatt (1,420 m, Whistler) it went from 176 cm to 23 cm in four hours at
// -4°C, and at Squamish (190 m) from 0 to 19 cm at +4°C, both 43 to 46 hours ahead. The trail cards add the model's
// change from now to the snow Environment Canada's analysis has now, so a snowed-in trail read "Likely snow-free from
// about Monday", its Monday cell a Loam number, and Where to ride today "likely prime Monday".
// tfSnowSeam(h, now): h's hourly snow depths (m) with that slide taken out. Hours up to `now` are as given, so "now"
// keeps its value. A slide is a run of 3 hours or more, 30 to 60 hours ahead (where the model changes), in which the
// depth, every hour,
//   - falls more than 2.5 cm (a melt that fast for hours is rare; a thin cover washed off in an hour or two is kept), or
//   - rises more than 0.5 cm on ground whose surface is 2°C or warmer and still is 6 hours later (h.soil_temperature_0cm:
//     under real snow the model's ground cools toward 0°C; a first snowfall on warm ground that then cools is kept).
// Later hours keep their own changes on top of the level before the slide. Anything else in the series is the
// weather's and stays. Only series with a reading every 3 hours or closer are touched. Still an estimate: what it can
// get wrong is a real melt of more than 2.5 cm an hour for 3 hours in that window, kept as snow.
// Used by the page (index.html snowAt) and the data jobs (scripts/build-loam-now.mjs, scripts/push-loam.mjs).
(function (root) {
  "use strict";
  var FALL = 0.025, RISE = 0.005, WARM = 2, WARM_AFTER = 6, STEP_H = 3, FROM_H = 30, TO_H = 60, RUN_H = 3;
  var done = typeof WeakMap === "function" ? new WeakMap() : null;
  function snowSeam(h, now) {
    var sd = h && h.snow_depth;
    if (!Array.isArray(sd) || !Array.isArray(h.time) || !(now >= 0) || now >= sd.length - 1) return sd;
    var kept = done && done.get(sd);
    if (kept && kept.now === now) return kept.out;
    var st = Array.isArray(h.soil_temperature_0cm) ? h.soil_temperature_0cm : [], n = sd.length, t0 = Date.parse(h.time[now] + "Z");
    var warm = function (i) { return st[i] != null && st[i] >= WARM; };
    // kind[i]: -1 a fall, 1 a rise on warm ground, 0 the weather's; len[i]: the hours the step covers.
    var kind = new Array(n).fill(0), len = new Array(n).fill(0), i, j;
    for (i = now + 1; i < n; i++) {
      if (sd[i] == null || sd[i - 1] == null) continue;
      var at = Date.parse(h.time[i] + "Z"), hours = (at - Date.parse(h.time[i - 1] + "Z")) / 3600000, lead = (at - t0) / 3600000, d = sd[i] - sd[i - 1];
      if (!(hours > 0 && hours <= STEP_H) || !(lead >= FROM_H && lead <= TO_H)) continue;
      len[i] = hours;
      if (d / hours < -FALL) kind[i] = -1;
      else if (d / hours > RISE && warm(i) && warm(Math.min(n - 1, i + WARM_AFTER))) kind[i] = 1;
    }
    // Only runs of RUN_H hours or more count.
    var skip = new Array(n).fill(false), any = false;
    for (i = now + 1; i < n; i = j) {
      j = i + 1;
      if (!kind[i]) continue;
      var total = len[i];
      while (j < n && kind[j] === kind[i]) total += len[j++];
      if (total >= RUN_H) { for (var k = i; k < j; k++) skip[k] = true; any = true; }
    }
    var out = sd;
    if (any) {
      out = sd.slice(0, now + 1);
      var level = sd[now];
      for (i = now + 1; i < n; i++) {
        var v = sd[i], was = sd[i - 1];
        if (v == null || was == null || level == null) { out.push(v); if (v != null) level = v; continue; }
        if (!skip[i]) level = Math.max(0, level + (v - was));
        out.push(Math.round(level * 1000) / 1000);
      }
    }
    if (done) done.set(sd, { now: now, out: out });
    return out;
  }
  if (typeof module !== "undefined" && module.exports) { module.exports = snowSeam; return; }
  root.tfSnowSeam = snowSeam;
})(typeof self !== "undefined" ? self : this);
