package com.allduf.trailmap;

import android.app.ActivityManager;
import android.content.ComponentCallbacks2;
import android.content.Context;
import android.content.res.Configuration;
import com.getcapacitor.JSObject;

// What the app knows when the page reports a crash, the same answer as the iPhone's AppHealth.swift (alex 2026-11-29:
// restarts in Skiing's 3D map with nothing to say why): whether this app process outlived the page (the page's own
// process can end and be reloaded while the app keeps running), and whether Android said memory was short just before.
//   { started: when this app process started (ms since 1970), warnings: low-memory calls since then, lastWarning: the
//     last one's time (ms, 0 = none), freeAtWarning / freeNow: MB the phone had free then / now (0 = unknown) }
// Nothing is sent anywhere from here: the page adds it to its own crash line (usage.js). TrailMap.health() returns it.
final class AppHealth {
    private AppHealth() {}
    private static double started = 0, lastWarning = 0;
    private static int warnings = 0, freeAtWarning = 0;
    private static boolean watching = false;

    static synchronized void start(Context ctx) {
        if (watching || ctx == null) return;
        watching = true;
        started = System.currentTimeMillis();
        final Context app = ctx.getApplicationContext();
        app.registerComponentCallbacks(new ComponentCallbacks2() {
            @Override public void onTrimMemory(int level) { if (level >= TRIM_MEMORY_RUNNING_LOW && level < TRIM_MEMORY_UI_HIDDEN) warned(app); }
            @Override public void onLowMemory() { warned(app); }
            @Override public void onConfigurationChanged(Configuration c) {}
        });
    }
    private static synchronized void warned(Context ctx) {
        warnings++;
        lastWarning = System.currentTimeMillis();
        freeAtWarning = freeMB(ctx);
    }
    static int freeMB(Context ctx) {
        try {
            ActivityManager am = (ActivityManager) ctx.getSystemService(Context.ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo m = new ActivityManager.MemoryInfo();
            am.getMemoryInfo(m);
            return (int) (m.availMem / (1024 * 1024));
        } catch (Exception e) { return 0; }
    }
    static synchronized JSObject now(Context ctx) {
        JSObject r = new JSObject();
        r.put("started", started);
        r.put("warnings", warnings);
        r.put("lastWarning", lastWarning);
        r.put("freeAtWarning", freeAtWarning);
        r.put("freeNow", freeMB(ctx));
        return r;
    }
}
