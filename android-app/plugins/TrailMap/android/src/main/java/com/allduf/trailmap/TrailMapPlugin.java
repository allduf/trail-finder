package com.allduf.trailmap;

import android.app.Activity;
import android.graphics.Color;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.ComponentActivity;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;

// The Android side of the iPhone's TrailMap plugin (ios-app/plugins/TrailMap): the same calls, so native-map.js on the
// website works unchanged in the Android app (alex 2026-11-21: native 3D on Android too).
//   open({ lat, lon, zoom, bearing, base, threeD, winter, esri, lang, lines, dots, dashes, layers }): the map screen
//     over the page (TrailMapScreen.java); a second open while it's up only sends the new data.
//   update({ lines, dots, dashes }): the trails again, as the page's map follows.
//   layer({ key, data }): one feature's data (NativeLayers.java; "base" is the map style picked on the page).
//   close(): leaves it, as Back does.
//   network(): { online, wifi }: on Wi-Fi or wired with no data limits (NetworkKind.java), for offline.js's home area.
//   features(): { keys } the native 3D features this build draws (the page opens the web 3D map for the others).
//   offline({ areas: [{ id, box, boxes, ski, sharp }] }): the saved areas this phone keeps its own copy of for native 3D
//     (OfflinePacks.java); answers { areas: { id: { pct, saved, active, bytes } } }, and "offlinePacks" with the same as
//     the copies download.
// Events: "moved" and "closed", as on the iPhone (TrailMapScreen.java), and "offlinePacks".
@CapacitorPlugin(name = "TrailMap")
public class TrailMapPlugin extends Plugin {
    private TrailMapScreen screen;
    private TrailMapScreen closing;   // a screen fading out after "closed": still torn down if the app goes meanwhile
    private OnBackPressedCallback back;

    // The map's own store is opened as the app starts, not with the first map: MapLibre first adds up everything in the store,
    // with every picture waiting behind it (alex's iPhone, 2026-12-22: 3-8 s for pictures the phone already had, 0.05 s the
    // second time; "Map load slowly", "3D opens blank" 2026-12-23). A turn later, so the page's own start isn't held.
    @Override
    public void load() {
        AppHealth.start(getContext());
        new android.os.Handler(android.os.Looper.getMainLooper()).post(() -> {
            try {
                android.content.Context ctx = getContext().getApplicationContext();
                org.maplibre.android.MapLibre.getInstance(ctx);
                MapMemory.setUp(ctx);
                new Thread(() -> WinterTiles.shared.loadFirst(ctx)).start();   // Winter's lists: a phone without them yet
            } catch (Throwable ignored) {}   // the first map does it then
        });
    }

    @PluginMethod
    public void open(PluginCall call) {
        final long askedAt = android.os.SystemClock.elapsedRealtime();   // where the open's times start (NativeTiming.java)
        double lat = call.getDouble("lat", 50.1), lon = call.getDouble("lon", -122.95);
        double zoom = call.getDouble("zoom", 12.0), bearing = call.getDouble("bearing", 0.0);
        String base = call.getString("base", "osm"), esri = call.getString("esri");
        boolean threeD = Boolean.TRUE.equals(call.getBoolean("threeD", false)), winter = Boolean.TRUE.equals(call.getBoolean("winter", false));
        boolean fr = "fr".equals(call.getString("lang"));
        // drawn: the page's Map and Topo, drawn by the phone (map-style.js), so names read the right way up at any turn.
        String drawnJson = call.getString("drawn");
        final boolean drawnNew = drawnJson != null && BaseStyles.setDrawn(drawnJson);
        NativeTrailDiff.Sent trails = new NativeTrailDiff.Sent(call);
        // under: the page's buttons, menus and cards stay on top, this map behind the web view (TrailMapScreen under).
        String underData = call.getString("under");
        // flat: opens seen straight down and stays so: the one map on Winter (alex 2026-11-22), where 2D is this map from
        // above and 3D only tips it (applyUnder "tilt"). Only under the page. Same as the iPhone's.
        boolean flat = Boolean.TRUE.equals(call.getBoolean("flat", false));
        Map<String, String> extra = new HashMap<>();
        JSObject layers = call.getObject("layers", new JSObject());
        if (layers != null) for (Iterator<String> it = layers.keys(); it.hasNext(); ) {
            String k = it.next();
            Object v = layers.opt(k);
            if (v instanceof String) extra.put(k, (String) v);
        }
        Activity a = getActivity();
        if (a == null) { call.reject("No screen to show the map on"); return; }
        a.runOnUiThread(() -> {
            if (screen != null && !screen.isLeft()) {
                screen.setTrails(trails);
                for (Map.Entry<String, String> e : extra.entrySet()) screen.setLayer(e.getKey(), e.getValue());
                if (drawnNew) screen.setLayer("drawn", "");
                call.resolve();
                return;
            }
            ViewGroup host = a.findViewById(android.R.id.content);
            if (host == null) { call.reject("No screen to show the map on"); return; }
            WebView web = getBridge() != null ? getBridge().getWebView() : null;
            boolean under = underData != null && threeD && web != null && web.getParent() instanceof ViewGroup;
            if (flat && !under) { call.reject("A flat map opens only under the page"); return; }
            TrailMapScreen s;
            try {
                s = new TrailMapScreen(a, this::fromScreen, lat, lon, zoom, bearing, base, threeD, winter, esri, fr, under);
            } catch (Throwable t) {
                // The map engine couldn't start on this phone (no 3D graphics support): the page keeps its own map.
                Throwable c = t.getCause() != null ? t.getCause() : t;
                call.reject("The native map couldn't start: " + c);
                return;
            }
            s.timing.start("open", askedAt);
            if (flat) s.noTiltIn();
            s.setTrails(trails);
            for (Map.Entry<String, String> e : extra.entrySet()) s.setLayer(e.getKey(), e.getValue());
            screen = s;
            if (under) {
                // Behind the web view, which turns see-through where its map was (the page hides its flat map once open
                // answers); a touch where the page shows nothing of its own comes to this map (passTouches).
                ViewGroup parent = (ViewGroup) web.getParent();
                parent.addView(s, parent.indexOfChild(web), new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                android.graphics.drawable.Drawable bg = web.getBackground();
                webBg = bg instanceof android.graphics.drawable.ColorDrawable ? ((android.graphics.drawable.ColorDrawable) bg).getColor() : Color.parseColor("#f2efe7");
                web.setBackgroundColor(Color.TRANSPARENT);
                // Touches come to this map once the page has hidden its flat map (show, below): until then the flat map
                // the person sees takes them.
                if (underData != null) s.setLayer("under", underData);
            } else {
                s.setAlpha(0);
                host.addView(s, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            }
            s.onStart();
            s.onResume();
            // Under the page, Back is the page's (it closes its own sheets and cards first, then this map: native.js).
            if (!under) watchBack(a, true);
            // Seamless from the flat map (as on the iPhone): the screen stays unseen over the page's flat map (it takes the
            // touches all the same) until its own map has drawn the same spot, then shows in a quick fade and (3D) tilts
            // up from flat. At most 2.5 s (no signal, slow tiles). Seen from above under the page (the one map, flat) it
            // waits for that drawing, up to 15 s: the page hides its own flat map once this answers, and on a slow
            // connection (alex's iPhone on LTE, 2026-11-28) the 2.5 s answer left a blank white map under the page's
            // buttons while the tiles came. drawn: false (nothing drawn in 15 s): the page closes it and keeps its own
            // flat map. 3D asked for (a tap) answers after 2.5 s once some ground is in, without drawn when it hasn't drawn
            // yet. With none in, the page's flat map stays, still taking the touches, until the first is or 8.5 s have gone
            // (alex 2026-12-23: "3D opens blank"). No signal at all, or over the page (this map has the touches then): 2.5 s as before.
            // Same as the iPhone's.
            boolean[] shown = { false };
            java.util.function.Consumer<Boolean> show = (drawn) -> {
                if (shown[0]) return;
                shown[0] = true;
                s.onReady = null;
                if (answer == s) { answer = null; answerNow = null; }
                if (s.isLeft()) { call.resolve(); return; }
                if (s.under) {   // the page hides its flat map once this answers (under: true), then the tilt
                    // Touches come to this map from then on (until then the flat map the person sees takes them).
                    boolean ok = !Boolean.FALSE.equals(drawn);
                    if (ok && web != null) { passTouches(web, s); seeThrough(web, s, true); }
                    JSObject r = new JSObject();
                    r.put("under", true);
                    if (drawn != null) r.put("drawn", drawn.booleanValue());
                    if (Boolean.TRUE.equals(drawn)) s.timing.mark("ready");
                    r.put("times", s.timing.snapshot());   // where the time went (NativeTiming.java)
                    s.openAnswered();
                    call.resolve(r);
                    if (ok) s.postDelayed(s::tiltIn, 150);
                    return;
                }
                s.animate().alpha(1).setDuration(180).withEndAction(() -> { s.tiltIn(); call.resolve(); }).start();
            };
            s.onReady = () -> show.accept(true);
            // Closed while it waited (the page's own close, "notDrawn"): answered at once, with nothing opened (fromScreen).
            answer = s;
            answerNow = () -> show.accept(false);
            if (under && flat) {
                s.postDelayed(() -> show.accept(false), 15000);
                // Shown as soon as the ground covers the screen (flatIn), not once the very last picture is in, as TrailMapPlugin.swift
                // (alex 2026-12-23: 67 pictures ready in about a second, 7.7 s waiting for one more from a slow network).
                // Nearly all of the pictures asked for in, or half of them 0.6 s after the first was asked for: the rest sharpens as it comes.
                s.postDelayed(new Runnable() {
                    @Override public void run() {
                        if (shown[0] || s.isLeft()) return;
                        if (s.flatIn()) show.accept(true);
                        else s.postDelayed(this, 100);
                    }
                }, 400);
            } else {
                long limit = android.os.SystemClock.elapsedRealtime() + (under && NetworkKind.now(getContext()).optBoolean("online", true) ? 8500 : 2500);   // no signal: nothing more comes. 8.5 s: after "notDrawn" (8 s, below)
                s.postDelayed(new Runnable() {
                    @Override public void run() {
                        if (shown[0]) return;
                        if (s.isLeft() || s.groundIn() || android.os.SystemClock.elapsedRealtime() >= limit) show.accept(null);
                        else s.postDelayed(this, 200);
                    }
                }, 2500);
            }
            // Still not one frame drawn 8 s after opening: the page goes back to its own flat map with a note ("notDrawn",
            // as the iPhone's), instead of its buttons over a black screen.
            checkDrawn(a, s);
        });
    }

    // Counted only while the app is on screen (in the background nothing draws): asked again 8 s later then.
    private void checkDrawn(Activity a, TrailMapScreen s) {
        s.postDelayed(() -> {
            if (s.isLeft() || s.framesDrawn > 0) return;
            if (!s.isShown() || !a.hasWindowFocus()) { checkDrawn(a, s); return; }
            android.os.PowerManager pm = (android.os.PowerManager) a.getSystemService(android.content.Context.POWER_SERVICE);
            JSObject d = new JSObject();
            d.put("lowPower", pm != null && pm.isPowerSaveMode());
            s.send("notDrawn", d);
        }, 8000);
    }

    // A touch on the web view where the page shows nothing of its own goes to the map under it, for the whole gesture.
    private boolean routing = false;
    private int webBg = 0xfff2efe7;   // the web view's own background, put back after (capacitor.config.json's by default)
    private void passTouches(WebView web, TrailMapScreen s) {
        routing = false;
        web.setOnTouchListener((v, e) -> {
            if (s.isLeft()) { routing = false; return false; }
            int act = e.getActionMasked();
            if (act == MotionEvent.ACTION_DOWN) routing = s.mapTakes(e.getX(), e.getY());   // the page's grid is in its own pixels
            if (!routing) return false;
            MotionEvent c = MotionEvent.obtain(e);
            c.offsetLocation(v.getLeft() - s.getLeft(), v.getTop() - s.getTop());
            s.dispatchTouchEvent(c);
            c.recycle();
            if (act == MotionEvent.ACTION_UP || act == MotionEvent.ACTION_CANCEL) routing = false;
            return true;
        });
    }
    // The web view see-through over the map under it (as the iPhone's TrailMapScreen.seeThrough). alex's iPhone,
    // 2026-12-02 11:44 AM: the map under the page said it had drawn, the page hid its flat map, and the screen showed
    // plain white until another sport was picked. Set again when the page hides its flat map, checked 1 s and 3 s later;
    // the page is told when it had to be fixed (alex's usage log).
    private void seeThrough(WebView web, TrailMapScreen s, boolean force) {
        if (s.isLeft() || screen != s) return;
        android.graphics.drawable.Drawable bg = web.getBackground();
        boolean wrong = bg instanceof android.graphics.drawable.ColorDrawable && Color.alpha(((android.graphics.drawable.ColorDrawable) bg).getColor()) > 2;
        if (force || wrong) { web.setBackgroundColor(Color.TRANSPARENT); web.invalidate(); }
        if (wrong) { JSObject d = new JSObject(); d.put("force", force); notifyListeners("seeThrough", d); }
        if (force) for (int t : new int[] { 1000, 3000 }) s.postDelayed(() -> seeThrough(web, s, false), t);
    }
    // The web view as it was, once the map under it goes.
    private void unpass() {
        WebView web = getBridge() != null ? getBridge().getWebView() : null;
        if (web == null) return;
        web.setOnTouchListener(null);
        web.setBackgroundColor(webBg);
        routing = false;
    }

    // Events from the screen to the page; "closed" also lets the page have its Back button again.
    // The screen whose open() is still waiting for its answer, and that answer with nothing opened.
    private TrailMapScreen answer;
    private Runnable answerNow;
    private void fromScreen(String name, JSObject data) {
        notifyListeners(name, data);
        if ("closed".equals(name)) {
            if (answer != null && answer == screen && answerNow != null) { Runnable r = answerNow; answer = null; answerNow = null; r.run(); }
            if (screen != null && screen.under) unpass();
            closing = screen;
            screen = null;
            Activity a = getActivity();
            if (a != null) watchBack(a, false);
        }
    }

    // The phone's Back button: closes the card first, then the map (back to the page), as "← Back" does.
    private void watchBack(Activity a, boolean on) {
        if (!(a instanceof ComponentActivity)) return;
        if (!on) { if (back != null) { back.remove(); back = null; } return; }
        if (back != null) back.remove();
        back = new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                TrailMapScreen s = screen;
                if (s == null) { remove(); back = null; return; }
                if (s.pageHasBack()) {
                    // The page's own Back (Capacitor's): it closes its tool or dialog.
                    setEnabled(false);
                    Activity a = getActivity();
                    if (a instanceof ComponentActivity) ((ComponentActivity) a).getOnBackPressedDispatcher().onBackPressed();
                    setEnabled(true);
                } else if (s.cardShown()) s.hideCard();
                else s.leave(false, false, null);
            }
        };
        ((ComponentActivity) a).getOnBackPressedDispatcher().addCallback(back);
    }

    @PluginMethod
    public void update(PluginCall call) {
        NativeTrailDiff.Sent trails = new NativeTrailDiff.Sent(call);
        // Changes that weren't taken (no screen) are said, so the page sends all of them again next time (trailDiff).
        Activity a = getActivity();
        if (a == null) { if (trails.diff) call.reject("No map to update"); else call.resolve(); return; }
        a.runOnUiThread(() -> {
            if (screen != null) { screen.setTrails(trails); call.resolve(); }
            else if (trails.diff) call.reject("No map to update");
            else call.resolve();
        });
    }

    @PluginMethod
    public void layer(PluginCall call) {
        String key = call.getString("key", ""), data = call.getString("data", "");
        // A ground picture the page painted ("T|..."): straight to the download thread waiting for it, never through the
        // main thread (hundreds come while Skiing's 3D opens). The iPhone gets these on its main thread already (WKWebView).
        if ("ground".equals(key) && data.startsWith("T|")) { NativeGround.Tiles.answer(data); call.resolve(); return; }
        run(call, () -> { if (screen != null) screen.setLayer(key, data); });
    }

    @PluginMethod
    public void features(PluginCall call) {
        JSObject r = new JSObject();
        r.put("keys", new JSArray(TrailMapScreen.featureKeys()));
        call.resolve(r);
    }

    @PluginMethod
    public void offline(PluginCall call) {
        org.json.JSONArray areas;
        try { areas = call.getArray("areas", new JSArray()); } catch (Exception e) { areas = new JSArray(); }
        final org.json.JSONArray list = areas;
        Activity a = getActivity();
        if (a == null) { call.resolve(); return; }
        a.runOnUiThread(() -> {
            OfflinePacks.shared.onChange = (st) -> notifyListeners("offlinePacks", st);
            OfflinePacks.shared.sync(a, list, call::resolve);
        });
    }

    // network(): { online, wifi } (NetworkKind.java), for the home area that saves itself on Wi-Fi (offline.js).
    @PluginMethod
    public void network(PluginCall call) {
        call.resolve(NetworkKind.now(getContext()));
    }

    // health(): whether this app process outlived the page, and Android's low-memory calls (AppHealth.java), for usage.js's crash line.
    @PluginMethod
    public void health(PluginCall call) {
        call.resolve(AppHealth.now(getContext(), Boolean.TRUE.equals(call.getBoolean("diags", false))));
    }

    @PluginMethod
    public void close(PluginCall call) {
        run(call, () -> { if (screen != null) screen.leave(false, false, null); });
    }

    private void run(PluginCall call, Runnable r) {
        Activity a = getActivity();
        if (a == null) { call.resolve(); return; }
        a.runOnUiThread(() -> { r.run(); call.resolve(); });
    }

    // The map follows the app's own comings and goings.
    @Override protected void handleOnStart() { if (screen != null) screen.onStart(); }
    @Override protected void handleOnResume() {
        if (screen == null) return;
        screen.onResume();
        // Back on screen: the web view still see-through over the map under it (as the iPhone's backOnScreen).
        WebView web = getBridge() != null ? getBridge().getWebView() : null;
        if (screen.under && web != null) seeThrough(web, screen, false);
    }
    @Override protected void handleOnPause() { if (screen != null) screen.onPause(); }
    @Override protected void handleOnStop() { if (screen != null) screen.onStop(); }
    @Override protected void handleOnDestroy() {
        if (screen != null) { if (screen.under) unpass(); screen.destroy(); screen = null; }
        if (closing != null) { closing.destroy(); closing = null; }
        if (back != null) { back.remove(); back = null; }
    }
}
