// window.tfGps: the GPS that records rides (navigate.js Ride mode, ride.html).
// In the iPhone app (ios-app/) it's the app's own GPS (plugins/TrailGps), which keeps going with the phone locked and
// keeps every fix, so the ones the page missed while iOS held it asleep come back with catchUp(). Anywhere else, or
// if the app's GPS can't start, it's the browser's watchPosition, which stops when the phone locks.
//   const w = tfGps.watch(onFix, onError, { after })   // onFix gets a browser-style position; after = ms, older fixes skipped
//                                  // onFix(position, more): more = true while newer missed fixes follow right behind it, so the
//                                  // page records it and draws only the last one
//   w.catchUp()   // the fixes missed since the last one passed on (call when the page shows again)
//   w.stop()      // stop the GPS (the app also forgets the kept fixes)
//   await tfGps.leftover(points, sport)   // a ride from before the page opened (the "carry on" box): the fixes the app's GPS
//                                  // kept after its last point (it carries on by itself when the app was closed
//                                  // mid-ride), added to points as [lat, lon, alt, time, acc]; gives how many
//   tfGps.release()   // no ride on this page any more (saved, dropped, or none): if the app's GPS still records one, stop it
//   await tfGps.recording()   // true when the app's GPS is still recording a ride by itself (it carried on after the
//                             // app was closed mid-ride): the page carries on with it without asking
//   await tfGps.battery()   // the phone's battery while recording, once a minute: [[time, level 0-100, charging 0/1]...]
//                           // (the app's own log from new app builds, kept with the phone locked; else the page's own
//                           // samples where the browser tells, while the page is open); tfRideStats.batteryUse reads it
(() => {
  const C = window.Capacitor;
  const native = !!(C && C.isNativePlatform && C.isNativePlatform() && C.nativePromise && C.addListener &&
    (C.PluginHeaders || []).some((h) => h.name === "TrailGps"));
  const OLD_MS = 5000;   // a live fix older than this was held back while the page slept
  const WEB_OPTS = { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 };

  function webWatch(onFix, onError) {
    const id = navigator.geolocation.watchPosition(onFix, onError, WEB_OPTS);
    return { native: false, stop: () => navigator.geolocation.clearWatch(id), catchUp: async () => {} };
  }

  let watching = 0;
  // The page's own battery samples (browsers that tell, such as Chrome on Android), once a minute while a ride records.
  let batLog = [], batTimer = 0, batN = 0;
  const batSample = async () => {
    try {
      const b = await navigator.getBattery();
      batLog.push([Date.now(), Math.round(b.level * 100), b.charging ? 1 : 0]);
      if (batLog.length > 1500) batLog = batLog.slice(-1500);
    } catch {}
  };
  const batOn = () => {
    if (!navigator.getBattery || batN++) return;
    batLog = batLog.filter((s) => s[0] > Date.now() - 12 * 3600000);   // the same ride carried on keeps its samples
    batSample();
    batTimer = setInterval(batSample, 60000);
  };
  const batOff = () => { if (batN && !--batN) { clearInterval(batTimer); batTimer = 0; } };
  async function battery() {
    if (native) {
      try {
        const r = await C.nativePromise("TrailGps", "battery", {});
        if (r && r.log && r.log.length) return r.log;
      } catch {}   // an app build from before 2026-12-07 has no battery log
    }
    return batLog.slice();
  }
  async function recording() {
    if (!native) return false;
    try { const r = await C.nativePromise("TrailGps", "fixes", { after: Date.now() }); return !!(r && r.recording === true); } catch { return false; }   // app builds from 2026-12-07 say so
  }
  async function leftover(points, sport) {
    if (!native || !points) return 0;
    const S = window.tfRideStats || {}, top = S.maxMs ? S.maxMs(sport) : 33, last0 = points[points.length - 1];
    let n = 0;
    try {
      const r = await C.nativePromise("TrailGps", "fixes", { after: last0 ? last0[3] : 0 });
      for (const f of (r && r.fixes) || []) {
        const last = points[points.length - 1];
        // The same as Ride mode keeps (navigate.js onFix): a good fix, or a weak one now and then; 5 m steps; no jumps.
        if (!(f.acc <= 30 || (S.weakOk && S.weakOk(f.acc, f.time, last)))) continue;
        if (last) {
          if (!(f.time > last[3])) continue;
          const d = S.metres ? S.metres(last, [f.lat, f.lon]) : 99, dt = (f.time - last[3]) / 1000;
          if (d < 5 || (dt < 10 && d / dt > top)) continue;
        }
        points.push([+f.lat.toFixed(6), +f.lon.toFixed(6), f.alt == null ? null : +f.alt.toFixed(1), f.time, Math.round(f.acc)]);
        n++;
      }
    } catch {}
    return n;
  }

  // My rides over the map (page-over.js) while Ride mode records on the map page: that ride keeps its GPS.
  const hostRides = () => { try { return !!(window.tfFramed && parent.tfRide && parent.tfRide.riding()); } catch { return false; } };
  async function release() {
    if (!native || watching || hostRides()) return;
    try {
      const r = await C.nativePromise("TrailGps", "fixes", { after: Date.now() });
      if (r && r.running && !watching) await C.nativePromise("TrailGps", "stop", {});
    } catch {}
  }

  function watch(onFix, onError, opts = {}) {
    batOn();
    if (!native) { const w = webWatch(onFix, onError), stop = w.stop; w.stop = () => { batOff(); stop(); }; return w; }
    watching++;
    let last = opts.after || 0, web = null, stopped = false, counted = true;
    const uncount = () => { if (counted) { counted = false; watching--; } };
    const take = (f, more) => {
      if (!f || stopped || !(f.time > last)) return;   // in order, each fix once (live and caught up ones overlap)
      last = f.time;
      onFix({ coords: { latitude: f.lat, longitude: f.lon, accuracy: f.acc, altitude: f.alt ?? null, altitudeAccuracy: null,
        speed: f.speed ?? null, heading: f.heading ?? null }, timestamp: f.time }, more === true);
    };
    const takeAll = (list) => { const l = list.filter((f) => f && f.time > last); l.forEach((f, i) => take(f, i < l.length - 1)); };
    // A page that slept can also be handed every fix it missed one by one, each drawn on its own: old ones wait for each
    // other, and go in together with what the phone kept.
    let old = [], oldT = 0;
    const live = (f) => {
      if (!f || (!oldT && !(Date.now() - f.time > OLD_MS))) { take(f); return; }
      old.push(f);
      if (!oldT) oldT = setTimeout(async () => { await catchUp(); const l = old; old = []; oldT = 0; if (!stopped) takeAll(l); }, 50);
    };
    const subs = [C.addListener("TrailGps", "fix", live),
      C.addListener("TrailGps", "error", () => onError({ code: 1, message: "Location is turned off for Trail Finder" }))];
    const catchUp = async () => {
      if (stopped || web) return;
      try { const r = await C.nativePromise("TrailGps", "fixes", { after: last }); if (!stopped) takeAll((r && r.fixes) || []); } catch {}
    };
    const w = {
      native: true,
      stop() {
        if (!stopped) batOff();
        uncount();
        stopped = true;
        subs.forEach((s) => s.remove());
        if (web) web.stop(); else C.nativePromise("TrailGps", "stop", {}).catch(() => {});
      },
      catchUp,
    };
    C.nativePromise("TrailGps", "start", {}).then(catchUp, (err) => {
      if (stopped) return;
      uncount();
      subs.forEach((s) => s.remove());
      if (err && err.code === "DENIED") { onError({ code: 1, message: err.message }); return; }
      web = webWatch(onFix, onError);   // the app's GPS failed some other way: the page's GPS still works unlocked
      w.native = false;
    });
    return w;
  }

  window.tfGps = { native, watch, leftover, release, recording, battery };
})();
