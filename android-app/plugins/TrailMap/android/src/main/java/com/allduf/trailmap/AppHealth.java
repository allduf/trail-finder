package com.allduf.trailmap;

import android.app.Activity;
import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.app.Application;
import android.content.ComponentCallbacks2;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.Settings;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.util.List;

// What the app knows when the page reports a crash, the same answer as the iPhone's AppHealth.swift (alex 2026-11-29:
// restarts in Skiing's 3D map with nothing to say why): whether this app process outlived the page (the page's own
// process can end and be reloaded while the app keeps running), and whether Android said memory was short just before.
//   { started: when this app process started (ms since 1970), warnings: low-memory calls since then, lastWarning: the
//     last one's time (ms, 0 = none), freeAtWarning / freeNow: MB the phone had free then / now (0 = unknown),
//     lastCrash: the time (ms) the app before this one came to the screen, when it ended while still on screen (0 = it
//     ended normally), with lastCrashWarning / lastCrashFree: its last low-memory call (ms, 0 = none) and MB free then }
// lastCrash (alex 2026-12-03, 3:11 PM: the app stopped while Skiing's 3D map opened and was reopened 2 minutes later,
// so the page's one-minute rule didn't count it and no alert came): "on screen" is kept on the phone from coming to
// the screen until leaving it, so an app that died on screen leaves it set, however late it reopens. Swiping it away
// from recent apps comes after leaving the screen, so it isn't a crash. Nor is a phone that switched off (flat battery,
// cold): the phone's start count is kept with the mark, and a phone started since doesn't count. Given once, then
// cleared. Same as AppHealth.swift.
// diags (alex 2026-12-13, after 3 Skiing 3D crashes with no report): why the app's last runs ended, from Android's own
// exit records (Android 11+): the reason (crash, native crash, low memory, killed...), whether it was on screen, its
// memory then and Android's short description. Each one given once, only when the page asks (usage sharing on).
// Nothing is sent anywhere from here: the page adds it to its own crash line (usage.js). TrailMap.health() returns it.
final class AppHealth {
    private AppHealth() {}
    private static double started = 0, lastWarning = 0;
    private static int warnings = 0, freeAtWarning = 0;
    private static boolean watching = false;
    private static double lastCrash = 0, lastCrashWarning = 0;
    private static int lastCrashFree = 0;
    private static SharedPreferences prefs;
    private static final String FG = "onScreen", BOOT = "boot", WARN = "warning", WARN_FREE = "warningFree";
    private static Context appCtx;

    // Which start of the phone this is: Android's own count (7.0+), else the start time to the nearest 10 s.
    private static long bootId() {
        try { int n = Settings.Global.getInt(appCtx.getContentResolver(), Settings.Global.BOOT_COUNT); if (n > 0) return n; } catch (Exception e) {}
        return -((System.currentTimeMillis() - SystemClock.elapsedRealtime()) / 10000);
    }

    static synchronized void start(Context ctx) {
        if (watching || ctx == null) return;
        watching = true;
        started = System.currentTimeMillis();
        final Context app = ctx.getApplicationContext();
        appCtx = app;
        prefs = app.getSharedPreferences("tfHealth", Context.MODE_PRIVATE);
        double fg = Double.longBitsToDouble(prefs.getLong(FG, 0));
        if (fg > 0 && prefs.getLong(BOOT, 0) == bootId()) {
            lastCrash = fg;
            double w = Double.longBitsToDouble(prefs.getLong(WARN, 0));
            if (w >= fg) { lastCrashWarning = w; lastCrashFree = prefs.getInt(WARN_FREE, 0); }
        }
        prefs.edit().clear().apply();
        if (app instanceof Application) ((Application) app).registerActivityLifecycleCallbacks(new Application.ActivityLifecycleCallbacks() {
            @Override public void onActivityResumed(Activity a) { onScreen(true); }
            @Override public void onActivityPaused(Activity a) { onScreen(false); }
            @Override public void onActivityCreated(Activity a, Bundle b) {}
            @Override public void onActivityStarted(Activity a) {}
            @Override public void onActivityStopped(Activity a) {}
            @Override public void onActivitySaveInstanceState(Activity a, Bundle b) {}
            @Override public void onActivityDestroyed(Activity a) {}
        });
        if (ctx instanceof Activity && ((Activity) ctx).hasWindowFocus()) onScreen(true);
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
        if (prefs != null) prefs.edit().putLong(WARN, Double.doubleToLongBits(lastWarning)).putInt(WARN_FREE, freeAtWarning).apply();
    }
    // commit(), not apply(): a crash just after coming to the screen must still find the mark (a few bytes, once a visit).
    private static synchronized void onScreen(boolean on) {
        if (prefs == null) return;
        if (on) prefs.edit().putLong(BOOT, bootId()).putLong(FG, Double.doubleToLongBits((double) System.currentTimeMillis())).commit();
        else prefs.edit().clear().apply();
    }
    static int freeMB(Context ctx) {
        try {
            ActivityManager am = (ActivityManager) ctx.getSystemService(Context.ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo m = new ActivityManager.MemoryInfo();
            am.getMemoryInfo(m);
            return (int) (m.availMem / (1024 * 1024));
        } catch (Exception e) { return 0; }
    }
    static synchronized JSObject now(Context ctx, boolean withDiags) {
        JSObject r = new JSObject();
        r.put("started", started);
        r.put("warnings", warnings);
        r.put("lastWarning", lastWarning);
        r.put("freeAtWarning", freeAtWarning);
        r.put("freeNow", freeMB(ctx));
        r.put("lastCrash", lastCrash);
        r.put("lastCrashWarning", lastCrashWarning);
        r.put("lastCrashFree", lastCrashFree);
        lastCrash = 0; lastCrashWarning = 0; lastCrashFree = 0;
        // The crash records only when the page can send them (usage sharing on); until then they stay new.
        if (withDiags) { JSArray d = diags(ctx); if (d.length() > 0) r.put("diags", d); }
        return r;
    }
    // The app's exits since the last one given that weren't ordinary (a person closing it, an app update): newest first.
    private static JSArray diags(Context ctx) {
        JSArray out = new JSArray();
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R || ctx == null) return out;
        try {
            SharedPreferences seen = ctx.getApplicationContext().getSharedPreferences("tfHealthDiag", Context.MODE_PRIVATE);
            long last = seen.getLong("last", 0), newest = last;
            ActivityManager am = (ActivityManager) ctx.getSystemService(Context.ACTIVITY_SERVICE);
            List<ApplicationExitInfo> list = am.getHistoricalProcessExitReasons(ctx.getPackageName(), 0, 5);
            boolean first = !seen.contains("last");   // the first look (a new build): older exits are history, not news
            for (ApplicationExitInfo e : list) {
                if (e.getTimestamp() <= last) continue;
                if (first) { newest = Math.max(newest, e.getTimestamp()); continue; }
                newest = Math.max(newest, e.getTimestamp());
                String why = reason(e.getReason());
                if (why == null) continue;
                boolean onScreen = e.getImportance() <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND;
                // Android closes apps in the background for memory all the time, and some phones log a swipe-away as a
                // signal: neither is a crash unless the app was on screen.
                if (!onScreen && (e.getReason() == ApplicationExitInfo.REASON_LOW_MEMORY || e.getReason() == ApplicationExitInfo.REASON_SIGNALED)) continue;
                StringBuilder t = new StringBuilder(why);
                t.append(onScreen ? " · on screen" : " · in the background");
                if (e.getPss() > 0) t.append(" · ").append(e.getPss() / 1024).append(" MB used");
                if (e.getDescription() != null && !e.getDescription().isEmpty()) t.append(" · ").append(e.getDescription().length() > 70 ? e.getDescription().substring(0, 70) : e.getDescription());
                JSObject o = new JSObject();
                o.put("at", (double) e.getTimestamp());
                o.put("text", t.toString());
                out.put(o);
            }
            if (newest > last || first) seen.edit().putLong("last", Math.max(newest, 1)).apply();
        } catch (Exception ex) {}
        return out;
    }
    // Android's exit reasons that are worth a look; null for ordinary ones.
    private static String reason(int r) {
        switch (r) {
            case ApplicationExitInfo.REASON_CRASH: return "Java crash";
            case ApplicationExitInfo.REASON_CRASH_NATIVE: return "native crash";
            case ApplicationExitInfo.REASON_ANR: return "not responding (ANR)";
            case ApplicationExitInfo.REASON_LOW_MEMORY: return "closed for low memory";
            case ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE: return "too much battery or CPU";
            case ApplicationExitInfo.REASON_INITIALIZATION_FAILURE: return "failed to start";
            case ApplicationExitInfo.REASON_SIGNALED: return "stopped by a signal";
            default: return null;
        }
    }
}
