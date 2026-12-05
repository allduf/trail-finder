// window.tfGps: the GPS that records rides (navigate.js Ride mode, ride.html).
// In the iPhone app (ios-app/) it's the app's own GPS (plugins/TrailGps), which keeps going with the phone locked and
// keeps every fix, so the ones the page missed while iOS held it asleep come back with catchUp(). Anywhere else, or
// if the app's GPS can't start, it's the browser's watchPosition, which stops when the phone locks.
//   const w = tfGps.watch(onFix, onError, { after })   // onFix gets a browser-style position; after = ms, older fixes skipped
//   w.catchUp()   // the fixes missed since the last one passed on (call when the page shows again)
//   w.stop()      // stop the GPS (the app also forgets the kept fixes)
//   await tfGps.leftover(points)   // a ride from before the page opened (the "carry on" box): the fixes the app's GPS
//                                  // kept after its last point (it carries on by itself when the app was closed
//                                  // mid-ride), added to points as [lat, lon, alt, time, acc]; gives how many
//   tfGps.release()   // no ride on this page any more (saved, dropped, or none): if the app's GPS still records one, stop it
(() => {
  const C = window.Capacitor;
  const native = !!(C && C.isNativePlatform && C.isNativePlatform() && C.nativePromise && C.addListener &&
    (C.PluginHeaders || []).some((h) => h.name === "TrailGps"));
  const WEB_OPTS = { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 };

  function webWatch(onFix, onError) {
    const id = navigator.geolocation.watchPosition(onFix, onError, WEB_OPTS);
    return { native: false, stop: () => navigator.geolocation.clearWatch(id), catchUp: async () => {} };
  }

  let watching = 0;
  async function leftover(points) {
    if (!native || !points) return 0;
    const S = window.tfRideStats || {}, last0 = points[points.length - 1];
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
          if (d < 5 || (dt < 10 && d / dt > 33)) continue;
        }
        points.push([+f.lat.toFixed(6), +f.lon.toFixed(6), f.alt == null ? null : +f.alt.toFixed(1), f.time, Math.round(f.acc)]);
        n++;
      }
    } catch {}
    return n;
  }

  async function release() {
    if (!native || watching) return;
    try {
      const r = await C.nativePromise("TrailGps", "fixes", { after: Date.now() });
      if (r && r.running && !watching) await C.nativePromise("TrailGps", "stop", {});
    } catch {}
  }

  function watch(onFix, onError, opts = {}) {
    if (!native) return webWatch(onFix, onError);
    watching++;
    let last = opts.after || 0, web = null, stopped = false, counted = true;
    const uncount = () => { if (counted) { counted = false; watching--; } };
    const take = (f) => {
      if (!f || stopped || !(f.time > last)) return;   // in order, each fix once (live and caught up ones overlap)
      last = f.time;
      onFix({ coords: { latitude: f.lat, longitude: f.lon, accuracy: f.acc, altitude: f.alt ?? null, altitudeAccuracy: null,
        speed: f.speed ?? null, heading: f.heading ?? null }, timestamp: f.time });
    };
    const subs = [C.addListener("TrailGps", "fix", take),
      C.addListener("TrailGps", "error", () => onError({ code: 1, message: "Location is turned off for Trail Finder" }))];
    const catchUp = async () => {
      if (stopped || web) return;
      try { const r = await C.nativePromise("TrailGps", "fixes", { after: last }); (r && r.fixes || []).forEach(take); } catch {}
    };
    const w = {
      native: true,
      stop() {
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

  window.tfGps = { native, watch, leftover, release };
})();
