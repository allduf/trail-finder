package com.allduf.trailfinder;

import static org.junit.Assert.assertTrue;

import android.app.Activity;
import android.app.Instrumentation;
import android.app.UiAutomation;
import android.os.Build;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.os.PowerManager;
import android.content.Context;
import android.util.Log;
import android.webkit.WebView;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry;
import androidx.test.runner.lifecycle.Stage;
import androidx.test.uiautomator.UiDevice;
import com.getcapacitor.BridgeActivity;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;
import org.junit.Test;
import org.junit.runner.RunWith;

// Native 3D on a real Android phone (Firebase Test Lab, .github/workflows/real-phones.yml; alex chose Test Lab
// 2026-11-29 for the first real-phone try). Until now Android's native 3D had only run on a simulator with no graphics
// card. The app here is the normal app on the live website; alex's switch (tf-admin) turns native 3D on.
// For each sport: open the app at Whistler, tap 3D like a finger, wait for the map, then 8 one-finger drags:
//   - opened: native 3D on screen (and tipped), or the flat map with the "couldn't draw" note (notDrawn);
//   - black: the share of near-black pixels in the map's part of the screen (a black map is what alex's iPhone showed
//     with Low Power Mode on, 2026-11-27);
//   - frames: how many new pictures the native map's own surface showed while the fingers moved (SurfaceFlinger's frame
//     statistics), and how often the map said it moved;
//   - "isn't responding": whether Android said the app stopped answering; memory; a screenshot.
// Then once more in Skiing with Battery Saver on: native 3D draws, or the flat map shows with the Battery Saver note.
// Memory, to tell a leak from a cache that fills up (polish plan, 2026-11-30): a sport may be listed more than once
// (the workflow's sports, e.g. two rounds then Skiing again), each listing is its own round, and memory is read twice
// per sport: with native 3D open (with the map style and the Layers switches that were on) and again once the app's
// screen has closed. A leak keeps climbing from round to round; a cache levels off.
// What stays behind (2026-11-30, the Samsung kept a little more after each sport): before each screen closes, the test
// keeps weak references to the app's screen, its web view, the native map's screen and its MapLibre view; once closed
// (and after a clean-up), it counts how many of every sport so far are still in memory ("alive"). Java holding on to
// old screens shows there; graphics memory that grows with nothing alive is MapLibre's or the graphics driver's own.
// The graphics memory is split: surfaces (EGL: the screens' picture buffers) and textures (GL: map pictures, letters).
// Each result is one "TFREAL {json}" log line (the workflow reads them from Test Lab's log). The test fails on a black
// map, native 3D that didn't open or drew nothing (outside Battery Saver), or "isn't responding"; never on slowness alone.
@RunWith(AndroidJUnit4.class)
public class RealPhoneTest {
    private static final String TAG = "TFREAL";
    private static final String APP = "com.allduf.trailfinder";
    private static final String SHOTS = "/sdcard/Download/tf";

    private final Instrumentation inst = InstrumentationRegistry.getInstrumentation();
    private final UiAutomation ua = inst.getUiAutomation();
    private final UiDevice dev = UiDevice.getInstance(inst);
    private final List<String> problems = new ArrayList<>();
    private final java.util.Map<String, Integer> rounds = new java.util.HashMap<>();
    private final java.util.Map<String, List<java.lang.ref.WeakReference<Object>>> watched = new java.util.LinkedHashMap<>();

    @Test
    public void native3dInEverySport() throws Exception {
        Bundle args = InstrumentationRegistry.getArguments();
        String list = args.getString("sports", "ski,mtb,hike,fish,hunt,moto");
        sh("mkdir -p " + SHOTS);
        sh("settings put global hide_error_dialogs 1");   // an "isn't responding" box never blocks the next sport
        // The screen stays on: the first run's Battery Saver pass ran with the screen gone dark after 30 s of no touch.
        sh("svc power stayon true");
        sh("settings put system screen_off_timeout 1800000");
        for (String p : new String[] { "ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION", "POST_NOTIFICATIONS" }) sh("pm grant " + APP + " android.permission." + p);
        JSONObject phone = new JSONObject()
            .put("kind", "phone").put("maker", Build.MANUFACTURER).put("model", Build.MODEL).put("android", Build.VERSION.RELEASE)
            .put("sdk", Build.VERSION.SDK_INT).put("gpu", gpu());
        JSONObject start = new JSONObject();
        mem(start);
        phone.put("memStartMB", start.opt("memMB"));
        Log.i(TAG, phone.toString());
        for (String sport : list.split("[,:]")) if (!sport.trim().isEmpty()) run(sport.trim(), false);
        if (!"false".equals(args.getString("lowpower", "true"))) {
            sh("cmd battery unplug");
            sh("settings put global low_power 1");
            sh("cmd power set-mode 1");
            Thread.sleep(2000);
            // What the app reads (PowerManager.isPowerSaveMode), not only the setting (as scripts/side-by-side/low-power.mjs).
            PowerManager pm = (PowerManager) inst.getTargetContext().getSystemService(Context.POWER_SERVICE);
            try {
                if (pm != null && pm.isPowerSaveMode()) run("ski", true);
                else {
                    problems.add("Battery Saver didn't turn on on this phone: the Battery Saver pass didn't run");
                    Log.i(TAG, new JSONObject().put("kind", "sport").put("sport", "ski").put("batterySaver", true).put("error", "Battery Saver didn't turn on").toString());
                }
            } finally { sh("cmd power set-mode 0"); sh("settings put global low_power 0"); sh("cmd battery reset"); }
        }
        sh("svc power stayon false");
        Log.i(TAG, new JSONObject().put("kind", "done").put("problems", new JSONArray(problems)).toString());
        assertTrue("Problems: " + problems, problems.isEmpty());
    }

    private void run(String sport, boolean lowPower) throws Exception {
        int round = rounds.merge(sport + lowPower, 1, Integer::sum);
        String name = sport + (lowPower ? "-battery-saver" : "") + (round > 1 ? "-" + round : "");
        JSONObject r = new JSONObject().put("kind", "sport").put("sport", sport).put("batterySaver", lowPower).put("round", round);
        String since = sh("date +%s").trim();   // seconds: logcat -T takes them (no spaces: these commands run without a shell)
        Activity a = null;
        try {
            a = launch();
            waitFor(a, "!!(window.tfLeaflet && document.getElementById('btn3d'))", 60);
            // A fresh page: the sport, alex's switch on, no welcome pop-ups.
            js(a, "(function(){localStorage.setItem('tf-admin','1');localStorage.setItem('tf:sport',JSON.stringify('" + sport + "'));"
                + "localStorage.setItem('tf:todayAuto','false');localStorage.setItem('tf:appUpdateSeen','99999:'+Date.now());"
                + "localStorage.setItem('tf:useOff','1');"   // the "Help make Trail Finder better?" question (usage.js) answered
                + "localStorage.removeItem('tfLagCheck');localStorage.removeItem('tf:colorBy');localStorage.setItem('tf:lockTip','1');"   // MTB's Loam round, the ride tip
                // The MTB round's test ride goes before the reload (a delete waits while a page holds the rides open).
                + "window.__tfOld=1;var go=function(){location.reload()};setTimeout(go,2000);"
                + "try{var q=indexedDB.deleteDatabase('trail-finder-rides');q.onsuccess=q.onerror=q.onblocked=go}catch(e){go()}return true})()");
            Thread.sleep(3000);
            // The new page: the old one's mark is gone (the old page can still answer for a moment while it unloads).
            waitFor(a, "!window.__tfOld && !!(window.tfLeaflet && document.getElementById('btn3d'))", 60);
            js(a, "(function(){var b=document.querySelector('dialog.tf-terms [data-terms=ok]');if(b)b.click();"
                + "document.querySelectorAll('dialog[open]').forEach(function(d){d.close()});"
                + "window.__tf={moves:0,notDrawn:null};var T=window.Capacitor&&Capacitor.Plugins&&Capacitor.Plugins.TrailMap;"
                + "if(T){T.addListener('moved',function(){window.__tf.moves++});T.addListener('notDrawn',function(e){window.__tf.notDrawn=e||{}})}"
                + "window.tfLeaflet.setView([50.09,-122.95],13);return true})()");
            // MTB's second round colours the trails by Loam (MTB review 2 P2): native 3D takes the flat map's lines with
            // their colours, so the snow and freeze line split along each trail shows the same (look at its screenshot).
            // Runs when the workflow lists MTB twice (sports=mtb,mtb), as it is started for this check.
            if ("mtb".equals(sport) && !lowPower && round == 2) {
                js(a, "(function(){var b=document.querySelector('#lmColours [data-c=loam]');if(b)b.click();return !!b})()");
                Thread.sleep(6000);   // the loam readings along the trails come in
                r.put("colours", js(a, "(document.querySelector('#lmColours [aria-pressed=true]')||{dataset:{}}).dataset.c||null"));
            }
            Thread.sleep(5000);
            // Into 3D with a real tap (native 3D opens only for a finger); the trip sheet's OK when it shows.
            // Up = native 3D and tipped. alex's one map (some sports) shows the native map seen from above first, and the
            // 3D button tips it (its label then says 2D); a native map without the tip still counts as open.
            // Any pop-up still over the page is closed first and named in the results (the first run's usage question
            // covered the 3D button in five sports).
            JSONArray pops = new JSONArray();
            for (int i = 0; i < 3 && !(nativeOpen(a) && tipped(a)); i++) {
                Object closed = js(a, "(function(){var n=[];document.querySelectorAll('dialog[open]').forEach(function(d){"
                    + "var h=d.querySelector('h1,h2,h3');n.push(((h&&h.textContent)||d.id||d.className||'pop-up').trim().slice(0,60));d.close()});return n})()");
                if (closed instanceof JSONArray) for (int k = 0; k < ((JSONArray) closed).length(); k++) pops.put(((JSONArray) closed).get(k));
                tap(a, "#btn3d");
                Thread.sleep(3000);
                js(a, "(function(){var b=document.querySelector('#tfRisk [data-rk=ok], #tfRisk .rk-ok');if(b&&b.offsetParent){b.click();return true}return false})()");
                Thread.sleep(4000);
            }
            if (pops.length() > 0) r.put("popups", pops);
            // Right after the 3D button (MTB review 2 P1): how much of the map is still a blank pale ground, with a picture.
            if (nativeOpen(a)) { r.put("paleEarly", paleShare()); sh("screencap -p " + SHOTS + "/" + name + "-early.png"); }
            // MTB: a ride recording started right after native 3D opened. The Android simulator said "Trail Finder isn't
            // responding" here (MTB review 2 P1, 2026-12-04); the "isn't responding" check below covers it.
            if ("mtb".equals(sport) && !lowPower && round == 1 && nativeOpen(a)) {
                js(a, "(function(){if(window.tfRide&&window.tfRide.start)window.tfRide.start();return true})()");
                Thread.sleep(8000);   // the time the simulator took to say "isn't responding"
                js(a, "(function(){document.querySelectorAll('dialog[open]').forEach(function(d){d.close()});return true})()");
                r.put("recording", js(a, "!!(window.tfRide&&window.tfRide.riding&&window.tfRide.riding())"));
                // Then the ride is dropped (Stop, Don't save) and the map goes back to Whistler: following the test phone's
                // own GPS would measure the rest of the round wherever Test Lab's phone is.
                js(a, "(function(){window.confirm=function(){return true};var s=document.getElementById('navStop'),d=document.getElementById('navDrop');"
                    + "if(s)s.click();setTimeout(function(){if(d)d.click();setTimeout(function(){window.tfLeaflet.setView([50.09,-122.95],13)},2000)},2300);return true})()");   // Don't save rests for 0.7 s after Stop
                Thread.sleep(4000);
            }
            Thread.sleep(20000);   // the ground and photos come in; a map that draws nothing goes back to 2D after 8 s
            Object nd = js(a, "window.__tf.notDrawn");
            boolean open = nativeOpen(a);
            r.put("opened", open ? (tipped(a) ? "native 3D" : "native, seen from above") : nd instanceof JSONObject ? "flat map with the note" : "not open");
            if (nd instanceof JSONObject) r.put("notDrawn", nd);
            r.put("toast", js(a, "(document.getElementById('tfToast')||{}).textContent||null"));   // the note stays in it after it fades
            r.put("black", open ? blackShare() : -1);
            r.put("pale", open ? paleShare() : -1);
            if (open) {
                js(a, "window.__tf.moves=0");
                sh("dumpsys SurfaceFlinger --timestats -disable");
                sh("dumpsys SurfaceFlinger --timestats -clear");
                sh("dumpsys SurfaceFlinger --timestats -enable");
                int w = dev.getDisplayWidth(), h = dev.getDisplayHeight();
                for (int k = 0; k < 8; k++) {
                    int dx = (k % 2 == 1 ? -1 : 1) * w / 3, dy = (k % 4 < 2 ? 1 : -1) * h / 11;
                    int cy = (int) (h * 0.42);
                    dev.swipe(w / 2 - dx / 2, cy - dy / 2, w / 2 + dx / 2, cy + dy / 2, 200);   // about 1 s each
                }
                Thread.sleep(1500);
                r.put("frames", frames(sh("dumpsys SurfaceFlinger --timestats -dump")));
                sh("dumpsys SurfaceFlinger --timestats -disable");
                r.put("moves", js(a, "window.__tf.moves"));
            }
            mem(r);
            // What was on: the map style and the Layers switches (the menu's pressed buttons, by their names).
            r.put("style", js(a, "(document.getElementById('basemap')||{}).value||null"));
            r.put("layers", js(a, "(function(){var n=[];document.querySelectorAll('#layersMenu button[aria-pressed=true]').forEach(function(b){"
                + "var e=b.querySelector('.lm-nm');var t=e&&e.firstChild?e.firstChild.textContent:(b.id||'');t=String(t).trim();if(t)n.push(t.slice(0,40))});return n})()"));
            sh("screencap -p " + SHOTS + "/" + name + ".png");
            watch(a);
        } catch (Throwable e) {
            r.put("error", String.valueOf(e.getMessage()));
            sh("screencap -p " + SHOTS + "/" + name + "-error.png");
        } finally {
            close(a);
        }
        // Once the screen has closed: what the native map gave back (a leak stays here, a cache may too, but levels off).
        if (a != null) {
            Thread.sleep(3000);
            JSONObject after = new JSONObject();
            mem(after);
            r.put("memAfterMB", after.opt("memMB")).put("gfxAfterMB", after.opt("gfxMB")).put("glAfterMB", after.opt("glMB"))
                .put("eglAfterMB", after.opt("eglMB")).put("texAfterMB", after.opt("texMB"));
            a = null;
            r.put("alive", alive());
            Thread.sleep(12000);   // and 15 s after closing: memory the driver gives back late
            JSONObject later = new JSONObject();
            mem(later);
            r.put("memLaterMB", later.opt("memMB")).put("gfxLaterMB", later.opt("gfxMB"));
        }
        boolean anr = anrSince(since);
        r.put("notResponding", anr);
        Log.i(TAG, r.toString());
        String opened = r.optString("opened", "");
        if (r.has("error")) problems.add(name + ": " + r.getString("error"));
        else if (anr) problems.add(name + ": Android said the app isn't responding");
        else if ("not open".equals(opened)) problems.add(name + ": native 3D didn't open and no note showed");
        else if (!lowPower && "flat map with the note".equals(opened)) problems.add(name + ": the native map drew nothing (the flat map and its note showed)");
        else if (r.optDouble("black", -1) > 0.9) problems.add(name + ": the map looks black");
        // Not in Skiing: its Winter map's snow is near-white too.
        else if (!"ski".equals(sport) && r.optDouble("pale", -1) > 0.85) problems.add(name + ": the map's ground is still blank (pale) 20 s after the 3D button");
        else if (r.optDouble("black", 0) < 0 && opened.startsWith("native")) Log.i(TAG, "black share not measured on this phone (" + name + ")");
        if (r.has("recording") && !r.optBoolean("recording")) problems.add(name + ": a ride recording didn't start right after native 3D opened");
    }

    // ---------- the app ----------
    // Opened from the shell like a tap on its icon. Some makers' Android (Xiaomi's, in the first run) stop an app from
    // opening its own screen while it is in the background, which is how a test's own launch looks to them.
    private Activity launch() throws Exception {
        sh("input keyevent KEYCODE_WAKEUP");
        sh("wm dismiss-keyguard");
        sh("am start -W -n " + APP + "/.MainActivity");
        for (int i = 0; i < 60; i++) {
            AtomicReference<Activity> found = new AtomicReference<>();
            inst.runOnMainSync(() -> {
                for (Activity x : ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED))
                    if (x instanceof BridgeActivity) found.set(x);
            });
            if (found.get() != null) return found.get();
            Thread.sleep(500);
        }
        throw new Exception("the app didn't open");
    }

    // Each sport starts from a closed screen, as before.
    private void close(Activity a) {
        if (a == null) return;
        try {
            inst.runOnMainSync(a::finish);
            for (int i = 0; i < 20 && !a.isDestroyed(); i++) Thread.sleep(500);
            Thread.sleep(1000);
        } catch (Exception ignored) {}
    }

    // ---------- what stays behind ----------
    // Weak references to this sport's screens (read from the app's own objects; a missing one is left out).
    private void watch(Activity a) {
        add("activities", a);
        try { add("webViews", web(a)); } catch (Exception ignored) {}
        try {
            Object plugin = ((BridgeActivity) a).getBridge().getPlugin("TrailMap").getInstance();
            Object screen = field(plugin, "screen");
            add("screens", screen);
            if (screen != null) add("mapViews", field(screen, "mapView"));
        } catch (Throwable ignored) {}
    }
    private void add(String kind, Object o) {
        if (o == null) return;
        watched.computeIfAbsent(kind, k -> new ArrayList<>()).add(new java.lang.ref.WeakReference<>(o));
    }
    private static Object field(Object o, String name) throws Exception {
        for (Class<?> c = o.getClass(); c != null; c = c.getSuperclass()) {
            try { java.lang.reflect.Field f = c.getDeclaredField(name); f.setAccessible(true); return f.get(o); } catch (NoSuchFieldException ignored) {}
        }
        return null;
    }
    // How many of every sport so far are still in memory, after a clean-up (the main thread's queue first, so nothing
    // waiting to run there holds one).
    private JSONObject alive() throws Exception {
        for (int i = 0; i < 3; i++) {
            inst.waitForIdleSync();
            Runtime.getRuntime().gc();
            System.runFinalization();
            Thread.sleep(500);
        }
        JSONObject o = new JSONObject();
        for (java.util.Map.Entry<String, List<java.lang.ref.WeakReference<Object>>> e : watched.entrySet()) {
            int n = 0;
            for (java.lang.ref.WeakReference<Object> w : e.getValue()) if (w.get() != null) n++;
            o.put(e.getKey(), n + " of " + e.getValue().size());
        }
        return o;
    }

    // ---------- the page ----------
    private static WebView web(Activity a) { return ((BridgeActivity) a).getBridge().getWebView(); }

    private Object js(Activity a, String expr) throws Exception {
        AtomicReference<String> out = new AtomicReference<>();
        CountDownLatch done = new CountDownLatch(1);
        a.runOnUiThread(() -> web(a).evaluateJavascript("(function(){try{return " + expr + "}catch(e){return null}})()", (v) -> { out.set(v); done.countDown(); }));
        if (!done.await(30, TimeUnit.SECONDS)) throw new Exception("the page didn't answer in 30 s");
        String v = out.get();
        return v == null || "null".equals(v) ? null : new JSONTokener(v).nextValue();
    }

    private void waitFor(Activity a, String expr, int seconds) throws Exception {
        for (int i = 0; i < seconds; i++) {
            if (Boolean.TRUE.equals(js(a, expr))) return;
            Thread.sleep(1000);
        }
        throw new Exception("the app's page never showed up");
    }

    private boolean nativeOpen(Activity a) throws Exception {
        return Boolean.TRUE.equals(js(a, "!!(window.tfNative && window.tfNative.isOpen && window.tfNative.isOpen())"));
    }

    private boolean tipped(Activity a) throws Exception {
        return Boolean.TRUE.equals(js(a, "/2D/.test((document.getElementById('btn3d')||{}).textContent||'')"));
    }

    // A real finger tap on an element of the page (where the web view sits on the screen, in its own pixels).
    private void tap(Activity a, String sel) throws Exception {
        Object o = js(a, "(function(){var e=document.querySelector('" + sel + "');if(!e)return null;var b=e.getBoundingClientRect();"
            + "return {x:b.left+b.width/2,y:b.top+b.height/2,d:devicePixelRatio}})()");
        if (!(o instanceof JSONObject)) return;
        JSONObject p = (JSONObject) o;
        int[] at = new int[2];
        CountDownLatch done = new CountDownLatch(1);
        a.runOnUiThread(() -> { web(a).getLocationOnScreen(at); done.countDown(); });
        done.await(10, TimeUnit.SECONDS);
        double d = p.getDouble("d");
        dev.click((int) Math.round(at[0] + p.getDouble("x") * d), (int) Math.round(at[1] + p.getDouble("y") * d));
    }

    // ---------- the phone ----------
    private String sh(String cmd) {
        try (ParcelFileDescriptor pfd = ua.executeShellCommand(cmd);
             InputStream in = new ParcelFileDescriptor.AutoCloseInputStream(pfd)) {
            return new String(readAll(in), "UTF-8");
        } catch (Exception e) {
            return "";
        }
    }

    private static byte[] readAll(InputStream in) throws Exception {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        byte[] buf = new byte[1 << 16];
        for (int n; (n = in.read(buf)) > 0; ) b.write(buf, 0, n);
        return b.toByteArray();
    }

    // The share of near-black pixels in the map's part of the screen (15% to 55% down), from a raw screen capture.
    private double blackShare() { return share(false); }

    // Share of the map's middle band that is a plain pale wash (near-white, no colour): native 3D's ground before its
    // pictures come in (MTB review 2 P1, Android simulator 2026-12-04: trail lines on a blank pale ground right after the
    // 3D button). Measured a few seconds after the tap and again at 20 s.
    private double paleShare() { return share(true); }

    private double share(boolean pale) {
        try (ParcelFileDescriptor pfd = ua.executeShellCommand("screencap");
             InputStream in = new ParcelFileDescriptor.AutoCloseInputStream(pfd)) {
            byte[] raw = readAll(in);
            ByteBuffer bb = ByteBuffer.wrap(raw).order(ByteOrder.LITTLE_ENDIAN);
            int w = bb.getInt(0), h = bb.getInt(4), fmt = bb.getInt(8);
            // Pixel formats: 1 RGBA_8888, 2 RGBX_8888, 5 BGRA_8888 (4 bytes), 4 RGB_565 (2 bytes).
            int bpp = fmt == 4 ? 2 : (fmt == 1 || fmt == 2 || fmt == 5) ? 4 : 0;
            if (w <= 0 || h <= 0 || bpp == 0) return -1;
            int head = raw.length - w * h * bpp;
            if (head < 12 || head > 64) return -1;
            int dark = 0, all = 0;
            for (int y = (int) (h * 0.15); y < (int) (h * 0.55); y += 8) {
                for (int x = 0; x < w; x += 8) {
                    int i = head + (y * w + x) * bpp, r, g, bl;
                    if (bpp == 2) { int v = (raw[i] & 255) | (raw[i + 1] & 255) << 8; r = (v >> 11 & 31) << 3; g = (v >> 5 & 63) << 2; bl = (v & 31) << 3; }
                    else { r = raw[i] & 255; g = raw[i + 1] & 255; bl = raw[i + 2] & 255; }
                    all++;
                    if (pale ? Math.min(r, Math.min(g, bl)) >= 225 && Math.max(r, Math.max(g, bl)) - Math.min(r, Math.min(g, bl)) < 12 : r < 20 && g < 20 && bl < 20) dark++;
                }
            }
            return all == 0 ? -1 : Math.round(1000.0 * dark / all) / 1000.0;
        } catch (Exception e) {
            return -1;
        }
    }

    // New pictures from the native map's own surface (SurfaceView) while the fingers moved: SurfaceFlinger's frame
    // statistics, the time from one shown picture to the next (present2present histogram, ms).
    private static JSONObject frames(String dump) throws Exception {
        List<Integer> gaps = new ArrayList<>();
        for (String blk : dump.split("\n(?=layerName\\s*=)")) {
            String name = firstMatch(blk, "(?m)^layerName\\s*=\\s*(.+)$");
            if (name == null || !name.contains(APP) || !name.contains("SurfaceView") || name.contains("Background")) continue;
            String h = firstMatch(blk, "present2present histogram[^\\n]*\\n([^\\n]+)");
            if (h == null) continue;
            Matcher m = Pattern.compile("(\\d+)ms=(\\d+)").matcher(h);
            while (m.find()) {
                int ms = Integer.parseInt(m.group(1)), c = Math.min(5000, Integer.parseInt(m.group(2)));
                if (ms < 1500) for (int i = 0; i < c; i++) gaps.add(ms);
            }
        }
        JSONObject s = new JSONObject().put("frames", gaps.size());
        if (gaps.isEmpty()) return s;
        Collections.sort(gaps);
        int n = gaps.size();
        int over = 0;
        for (int g : gaps) if (g > 50) over++;
        return s.put("median", gaps.get(n / 2)).put("p95", gaps.get(Math.min(n - 1, (int) (n * 0.95)))).put("worst", gaps.get(n - 1)).put("over50", over);
    }

    // The app's whole memory, and the part of it that is pictures for the screen (Graphics: the map's textures on a real
    // graphics chip, counted in the total on real phones).
    private void mem(JSONObject r) throws Exception {
        String d = sh("dumpsys meminfo " + APP);
        String m = firstMatch(d, "TOTAL PSS:\\s*(\\d+)");
        if (m == null) m = firstMatch(d, "TOTAL\\s+(\\d+)");
        r.put("memMB", m == null ? -1 : Math.round(Integer.parseInt(m) / 1024f));
        String g = firstMatch(d, "Graphics:\\s*(\\d+)");
        if (g != null) r.put("gfxMB", Math.round(Integer.parseInt(g) / 1024f));
        // The graphics chip's own share (the GL and EGL rows of the table: textures and buffers the driver holds).
        int gl = 0;
        for (String row : new String[] { "GL mtrack", "EGL mtrack" }) {
            String v = firstMatch(d, "(?m)^\\s*" + row + "\\s+(\\d+)");
            if (v == null) continue;
            gl += Integer.parseInt(v);
            r.put(row.startsWith("EGL") ? "eglMB" : "texMB", Math.round(Integer.parseInt(v) / 1024f));
        }
        if (gl > 0) r.put("glMB", Math.round(gl / 1024f));
    }

    // The graphics chip: SurfaceFlinger's GLES line, or the chip's name (Pixels' SurfaceFlinger has no GLES line).
    private String gpu() {
        String g = firstMatch(sh("dumpsys SurfaceFlinger"), "GLES: ([^\\n]+)");
        if (g == null || g.isEmpty()) g = sh("getprop ro.soc.model").trim();
        return g == null || g.isEmpty() ? null : g;
    }

    // Whether Android said the app stopped answering ("isn't responding") since this sport started: the log lines from
    // that time on (a count over the whole log could miss one once older lines scroll out).
    private boolean anrSince(String since) {
        String log = !since.matches("\\d+") ? sh("logcat -d -s ActivityManager:E") : sh("logcat -d -T " + since + ".000 -s ActivityManager:E");
        return log.contains("ANR in " + APP);
    }

    private static String firstMatch(String s, String re) {
        if (s == null) return null;
        Matcher m = Pattern.compile(re).matcher(s);
        return m.find() ? m.group(1).trim() : null;
    }
}
