package com.allduf.trailmap;

import static org.maplibre.android.style.expressions.Expression.all;
import static org.maplibre.android.style.expressions.Expression.eq;
import static org.maplibre.android.style.expressions.Expression.get;
import static org.maplibre.android.style.expressions.Expression.gt;
import static org.maplibre.android.style.expressions.Expression.has;
import static org.maplibre.android.style.expressions.Expression.interpolate;
import static org.maplibre.android.style.expressions.Expression.linear;
import static org.maplibre.android.style.expressions.Expression.literal;
import static org.maplibre.android.style.expressions.Expression.neq;
import static org.maplibre.android.style.expressions.Expression.product;
import static org.maplibre.android.style.expressions.Expression.stop;
import static org.maplibre.android.style.expressions.Expression.sum;
import static org.maplibre.android.style.expressions.Expression.toColor;
import static org.maplibre.android.style.expressions.Expression.zoom;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.PointF;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.JSObject;
import org.maplibre.android.tile.TileOperation;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.maplibre.android.MapLibre;
import org.maplibre.android.camera.CameraPosition;
import org.maplibre.android.camera.CameraUpdateFactory;
import org.maplibre.android.geometry.LatLng;
import org.maplibre.android.geometry.LatLngBounds;
import org.maplibre.android.location.LocationComponent;
import org.maplibre.android.location.LocationComponentActivationOptions;
import org.maplibre.android.location.modes.CameraMode;
import org.maplibre.android.location.modes.RenderMode;
import org.maplibre.android.maps.MapLibreMap;
import org.maplibre.android.maps.MapLibreMapOptions;
import org.maplibre.android.maps.MapView;
import org.maplibre.android.maps.Style;
import org.maplibre.android.maps.TerrainLoadMode;
import org.maplibre.android.style.layers.CircleLayer;
import org.maplibre.android.style.layers.FillLayer;
import org.maplibre.android.style.expressions.Expression;
import org.maplibre.android.style.layers.Layer;
import org.maplibre.android.style.layers.LineLayer;
import org.maplibre.android.style.layers.Property;
import org.maplibre.android.style.layers.PropertyFactory;
import org.maplibre.android.style.layers.SymbolLayer;
import org.maplibre.android.style.sources.GeoJsonSource;
import org.maplibre.android.style.terrain.Terrain;
import org.maplibre.geojson.Feature;
import org.maplibre.geojson.Point;

// A trail map drawn by the Android phone itself (MapLibre Native), the Android side of the iPhone's TrailMapScreen
// (ios-app/plugins/TrailMap/.../TrailMapPlugin.swift): the same screen, from the same calls (TrailMapPlugin.java), for
// native-map.js on the website. It sits over the page (the app's web view) until it's left.
//   lines, dots: GeoJSON FeatureCollections as text. Lines carry c (colour), w (width), o (opacity), d (dash key, "" for
//   solid); dots carry r (radius), c, w, f (fill), fo (fill opacity). A named trail or dot carries n (its name), and
//   i (its number on the page) when it has its own tap handler there; lb is the name written along a line in 3D.
//   dashes: the dash keys in use, joined by "|", each a dash pattern in line widths ("2.00,1.20"; "0,2.2" is dots).
// threeD: satellite photos (and the other base maps) draped over the mountains (Mapterhorn heights), tilted, with the
// same trails, names, roads and peaks as the iPhone's native 3D (BaseStyles.java); winter adds Skiing's Winter map.
// "Layers" closes it with layers: true in "closed": the page opens its own 3D map there with its Layers open, for what
// this Android build doesn't draw yet (native for viewing, web for tools, alex 2026-11-20).
// Events back to the page: "moved" { lat, lon, zoom, bearing, hand } after each move (hand: by finger; the page loads the trails there and
// sends them with update), "fingers" as a finger starts moving the map, and "closed" { lat, lon, zoom, bearing, details, layers, open, tapLat, tapLon, feature? }.
@SuppressLint("ViewConstructor")
final class TrailMapScreen extends FrameLayout {
    interface Events { void send(String name, JSObject data); }
    // A feature that watches the fingers on the map (NativeFingers.java); the map still gets every touch.
    interface TouchWatcher { void onTouch(android.view.MotionEvent e); }
    private final List<TouchWatcher> watchers = new ArrayList<>();

    // The map styles, in the order the style button goes through them (as the iPhone's).
    private static final String[][] FLAT = { { "osm", "Map" }, { "topo", "Topo" }, { "sat", "Satellite" }, { "vector", "Sharp" } };
    private static final String[][] THREE_D = { { "sat", "Satellite" }, { "topo", "Topo" }, { "osm", "Map" } };
    private static final double TILT = 65;        // the web 3D map eases to 70
    private static final int INK = Color.rgb(20, 33, 26);
    private static final int PAPER = Color.rgb(242, 239, 231);
    private static final String EMPTY = "{\"type\":\"FeatureCollection\",\"features\":[]}";
    // In 3D, dotted lines (approach and uphill routes, unofficial trails) are drawn as the web 3D map draws them
    // (map3d.js DOT_GROW, DOT_BAND): dots 1.3 times wider, on a dark see-through band.
    private static final float DOT_GROW = 1.3f, DOT_BAND = 2.5f;

    private final Activity activity;
    private final Events events;
    private final boolean threeD, winter, fr;
    private final String esri;
    private final LatLng start;
    private final double startZoom, startBearing;
    private String base;
    private final MapView mapView;
    private MapLibreMap map;
    private String lines = EMPTY, dots = EMPTY;
    private List<String> dashKeys = new ArrayList<>();
    private final Set<String> dashLayers = new LinkedHashSet<>();
    private int picked = -1;
    private LatLng pickedAt = new LatLng(0, 0);
    private String pickedFeature;
    private boolean left = false, tilted = false, located = false, wantMe = false;
    // Fresh Winter photo lists unlike the kept ones drawn at start: Winter's style again (WinterTiles.onChanged).
    private final Runnable listsChanged = () -> { if (!left && map != null && "winter".equals(base)) setStyle("winter"); };
    // ---------- under the page (alex 2026-11-22: "i want to keep the same interface for both i never want the map to
    // switch from web to native map"), as on the iPhone (TrailMapScreen.under in TrailMapPlugin.swift) ----------
    // The page's own buttons, menus, bottom bar and cards stay on top, as on the flat map; this map sits behind the web
    // view and takes the touches where the page shows nothing (TrailMapPlugin passes them on, mapTakes). Its own Back,
    // Layers, style and Me buttons and its trail card don't show: the page's do that. A trail tapped here opens the
    // page's card ("tap"); Details on a feature's card opens on the page ("details") and this map stays. The page
    // closes it (its 2D button, or Back once the page has nothing else to close).
    final boolean under;
    private float maskCell = 0;
    private int maskCols = 0, maskRows = 0;
    private byte[] maskBits = new byte[0];
    private int uiTop = 0, uiBottom = 0;   // the page's rows of buttons, in px from the top and bottom
    private PointF lastTouch;      // where the finger last lifted: a tap's own spot (over the mountains, a spot worked back
    private long lastTouchAt = 0;  // from the map's tap can sit off the finger)
    private final List<NativeLayer> features;

    private final FrameLayout area;
    private final TextView styleBtn;
    private final LinearLayout card;
    private final View cardSwatch;
    private final TextView cardName, cardSub, cardDetails;
    private final LinearLayout toolStack;

    TrailMapScreen(Activity activity, Events events, double lat, double lon, double zoom, double bearing, String base,
                   boolean threeD, boolean winter, String esri, boolean fr, boolean under) {
        super(activity);
        this.under = under;
        this.activity = activity;
        this.events = events;
        this.threeD = threeD;
        this.winter = threeD && winter;
        this.fr = fr;
        this.esri = esri != null && esri.startsWith("https://") && esri.contains("{z}") ? EsriEven.own(esri) : null;
        this.start = new LatLng(lat, lon);
        this.startZoom = zoom;
        this.startBearing = bearing;
        String b = "sathybrid".equals(base) ? "sat" : base;
        // 3D opens in the flat map's style where it has it (Topo, Map), so the change to 3D shows no other map.
        if (threeD) this.base = this.winter && "winter".equals(b) ? "winter" : listed(THREE_D, b) ? b : "sat";
        else this.base = listed(FLAT, b) ? b : "osm";
        features = threeD ? NativeLayers.make() : new ArrayList<>();
        setBackgroundColor(PAPER);
        setClickable(true);   // nothing under the screen gets a touch

        // MapLibre first: its download client reads the app's name from it the first time it's touched (TileRewriter).
        MapLibre.getInstance(activity);
        MapMemory.setUp(activity);   // up to 500 MB of map kept after it's seen (MapMemory.java)
        if (threeD) WinterTiles.shared.install(activity);           // the photo address rewriter (Winter, late-summer mountains)
        // The lists of photo squares: the copy kept from the last time is read now, so Winter shows from the start (WinterTiles
        // loadQuick: a cold start waited 2-3 s for them over the network, Sentry 2026-12-14); fresh ones come after.
        if (this.winter) { WinterTiles.shared.loadQuick(activity, (ok) -> {}); WinterTiles.shared.onChanged(listsChanged); }

        MapLibreMapOptions opts = MapLibreMapOptions.createFromAttributes(activity)
            .logoEnabled(false)
            .compassEnabled(true)
            .attributionEnabled(true)
            .camera(new CameraPosition.Builder().target(start).zoom(startZoom).bearing(startBearing).build());
        mapView = new MapView(activity, opts);
        mapView.onCreate(null);
        mapView.setOnTouchListener((v, e) -> {
            if (e.getActionMasked() == android.view.MotionEvent.ACTION_UP) { lastTouch = new PointF(e.getX(), e.getY()); lastTouchAt = e.getEventTime(); }
            for (TouchWatcher w : watchers) { try { w.onTouch(e); } catch (Exception ignored) {} }
            return false;   // the map still gets every touch
        });
        addView(mapView, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT));
        testNoDraw = testNoDraw(activity);
        if (testNoDraw) {   // the "Low power 3D" test only (see testNoDraw): black over the map, as alex's iPhone showed
            View black = new View(activity);
            black.setBackgroundColor(Color.BLACK);
            addView(black, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT));
        }

        // Where the map's own buttons go: the screen inside the phone's bars (insets below).
        area = new FrameLayout(activity);
        addView(area, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT));

        TextView back = pill("← Back", (v) -> leave(false, false, null));
        area.addView(back, at(Gravity.TOP | Gravity.START, 12, 8, 0, 0));
        if (under) back.setVisibility(GONE);   // the page's own buttons do these
        TextView tag = new TextView(activity);
        tag.setText("");
        tag.setTextColor(Color.WHITE);
        tag.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        tag.setTypeface(Typeface.DEFAULT_BOLD);
        tag.setPadding(dp(10), dp(3), dp(10), dp(3));
        tag.setBackground(round(Color.argb(191, 20, 33, 26), 11));
        area.addView(tag, at(Gravity.TOP | Gravity.CENTER_HORIZONTAL, 0, 18, 0, 0));
        tag.setVisibility(GONE);   // no "(test)" label any more (alex 2026-11-25, "keep the app professional")
        toolStack = new LinearLayout(activity);
        toolStack.setOrientation(LinearLayout.VERTICAL);
        toolStack.setGravity(Gravity.END);
        area.addView(toolStack, at(Gravity.TOP | Gravity.END, 0, 8, 12, 0));
        if (under) toolStack.setVisibility(GONE);   // the page's own search bar and Tools: no Search or Tools pills over the page

        LinearLayout bottom = new LinearLayout(activity);
        bottom.setOrientation(LinearLayout.VERTICAL);
        LinearLayout row = new LinearLayout(activity);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.END);
        if (threeD) row.addView(withIcon(pill("Layers", (v) -> layersTapped()), "layers"), gap());
        styleBtn = withIcon(pill(styleTitle(), (v) -> nextStyle()), "map");
        row.addView(styleBtn, gap());
        row.addView(pill("◎ Me", (v) -> locate()));
        LinearLayout.LayoutParams rowAt = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        rowAt.setMargins(dp(12), 0, dp(12), dp(12));
        bottom.addView(row, rowAt);
        if (under) row.setVisibility(GONE);

        // The trail card: name, colour, Details (opens the trail's details on the page) and ✕.
        card = new LinearLayout(activity);
        card.setOrientation(LinearLayout.HORIZONTAL);
        card.setGravity(Gravity.CENTER_VERTICAL);
        card.setBackground(round(Color.WHITE, 16));
        card.setElevation(dp(8));
        card.setPadding(dp(14), dp(14), dp(8), dp(14));
        card.setVisibility(GONE);
        card.setClickable(true);
        cardSwatch = new View(activity);
        LinearLayout.LayoutParams sw = new LinearLayout.LayoutParams(dp(8), dp(34));
        sw.setMarginEnd(dp(10));
        card.addView(cardSwatch, sw);
        LinearLayout text = new LinearLayout(activity);
        text.setOrientation(LinearLayout.VERTICAL);
        cardName = new TextView(activity);
        cardName.setTextColor(INK);
        cardName.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        cardName.setTypeface(Typeface.DEFAULT_BOLD);
        cardName.setMaxLines(2);
        cardName.setEllipsize(TextUtils.TruncateAt.END);
        cardSub = new TextView(activity);
        cardSub.setTextColor(Color.DKGRAY);
        cardSub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        cardSub.setMaxLines(1);
        cardSub.setVisibility(GONE);
        text.addView(cardName);
        text.addView(cardSub);
        card.addView(text, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        cardDetails = pill("Details ›", (v) -> leave(true, false, null));
        LinearLayout.LayoutParams dl = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        dl.setMarginStart(dp(8));
        card.addView(cardDetails, dl);
        TextView shut = new TextView(activity);
        shut.setText("✕");
        shut.setTextColor(INK);
        shut.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        shut.setGravity(Gravity.CENTER);
        shut.setOnClickListener((v) -> showCard(null));
        card.addView(shut, new LinearLayout.LayoutParams(dp(40), dp(40)));
        LinearLayout.LayoutParams cardAt = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        cardAt.setMargins(dp(12), 0, dp(12), dp(12));
        bottom.addView(card, cardAt);
        area.addView(bottom, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT, Gravity.BOTTOM));

        ViewCompat.setOnApplyWindowInsetsListener(this, (v, ins) -> { inset(ins); return ins; });

        mapView.getMapAsync(this::ready);
    }

    // ---------- the phone's bars (status bar, navigation) ----------
    @Override
    protected void onAttachedToWindow() {
        super.onAttachedToWindow();
        WindowInsetsCompat ins = ViewCompat.getRootWindowInsets(this);
        if (ins != null) inset(ins);
        ViewCompat.requestApplyInsets(this);
    }
    private int barTop = 0, barBottom = 0;
    private void inset(WindowInsetsCompat ins) {
        Insets s = ins.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
        barTop = s.top; barBottom = s.bottom; barLeft = s.left; barRight = s.right;
        padArea();
    }
    private int barLeft = 0, barRight = 0;
    // The phone's bars only where the map reaches the screen's edge (a tool's page bar may sit between).
    private void padArea() {
        if (under) area.setPadding(barLeft, Math.max(barTop, uiTop), barRight, Math.max(barBottom, uiBottom));   // between the page's rows
        else area.setPadding(barLeft, insetTop > 0 ? 0 : barTop, barRight, insetBottom > 0 ? 0 : barBottom);
        if (map != null) placeMapMarks();
    }

    // ---------- a tool of the page's (NativeTools): its bars show above and below, the map between ----------
    // top and bottom in the page's points (CSS pixels, dp here) from the screen's edges.
    private int insetTop = 0, insetBottom = 0;
    private boolean aside = false;
    void setToolInsets(float top, float bottom) {
        if (under) return;   // the tool's bar is on the page, over this map: nothing to make room for
        float h = heightDp();
        if (h <= 0) return;
        float t = Math.max(0, Math.min(top, h * 0.6f)), b = Math.max(0, Math.min(bottom, h * 0.75f));
        if (t + b > h - 160) return;          // no room left for a map: keep it as it is
        int ti = dp(Math.round(t)), bi = dp(Math.round(b));
        if (ti == insetTop && bi == insetBottom) return;
        insetTop = ti; insetBottom = bi;
        if (getLayoutParams() instanceof MarginLayoutParams) {
            MarginLayoutParams lp = (MarginLayoutParams) getLayoutParams();
            lp.topMargin = ti; lp.bottomMargin = bi;
            setLayoutParams(lp);
        }
        padArea();
    }
    // A dialog of the page's is open (or there's no room for a map): the screen steps aside until it's answered.
    void stepAside(boolean on) {
        if (on) layersAsked = false;
        if (under) return;   // the page's dialog is over this map already
        if (aside == on) return;
        aside = on;
        animate().cancel();
        if (on) animate().alpha(0).setDuration(200).withEndAction(() -> { if (aside) setVisibility(INVISIBLE); }).start();
        else { setVisibility(VISIBLE); animate().alpha(1).setDuration(200).start(); }
    }
    // Back goes to the page while its tool or dialog is showing (it closes them there).
    boolean pageHasBack() { return aside || insetTop > 0 || insetBottom > 0; }
    // The whole screen's height, not the map's between a tool's bars (the margins set above shrink this view itself).
    float heightDp() {
        android.view.ViewParent p = getParent();
        int h = p instanceof View && ((View) p).getHeight() > 0 ? ((View) p).getHeight() : getHeight() + insetTop + insetBottom;
        return h / getResources().getDisplayMetrics().density;
    }
    // MapLibre's compass under Back, its credits (ⓘ) at the bottom left, above the phone's bar.
    private void placeMapMarks() {
        map.getUiSettings().setCompassMargins(0, (under ? Math.max(barTop, uiTop) + dp(8) : barTop + dp(64)), dp(14), 0);
        map.getUiSettings().setAttributionMargins(dp(6), 0, 0, (under ? Math.max(barBottom, uiBottom) : barBottom) + dp(6));
    }

    // ---------- the map ----------
    private void ready(MapLibreMap m) {
        if (left || destroyed) return;
        map = m;
        mapView.addOnDidFinishRenderingFrameListener((fully, frameEncodingTime, frameRenderingTime) -> {
            if (testNoDraw) return;
            framesDrawn++;
            if (openTiming || switchWaiting) timedFrame(fully);
        });
        // The photos' last news, by tile (as TrailMapPlugin.swift, alex's iPhone on LTE 2026-12-01: a white Winter map that
        // said it had drawn): while the open waits for its first drawing, a map fully drawn with photos failed and none
        // come loads its style again after 2 s, twice at most, and the page keeps its own flat map meanwhile.
        // Memory short (as TrailMapPlugin.swift, alex's iPhone 2026-12-01 5:44 PM: the map went black a moment after drawing):
        // the page is told (alex's usage log) and the map is drawn again (redraw()). Let go of in destroy(). Android 14 and
        // later send no such warning to an app on screen: redraw() also runs on resume.
        memory = new android.content.ComponentCallbacks2() {
            @Override public void onTrimMemory(int level) { if (level >= TRIM_MEMORY_RUNNING_LOW && level < TRIM_MEMORY_UI_HIDDEN) memoryLow(); }
            @Override public void onLowMemory() { memoryLow(); }
            @Override public void onConfigurationChanged(android.content.res.Configuration c) {}
        };
        activity.getApplicationContext().registerComponentCallbacks(memory);
        mapView.addOnTileActionListener((op, x, y, z, wrap, oz, sourceId) -> {
            timing.tile(op);
            if (PHOTO_SOURCES.contains(sourceId) || "names".equals(sourceId) || "far".equals(sourceId)) {
                String t = sourceId + "/" + z + "/" + x + "/" + y;
                MAIN.post(() -> count(t, op));
            }
            // The saved map's own squares (NativeOffline), close enough to be the area's: ground too, with no signal (flatIn).
            else if (sourceId.startsWith("tf-off-ofm-") && z >= 8 && op == TileOperation.EndParse) { String t = "saved/" + z + "/" + x + "/" + y; MAIN.post(() -> count(t, op)); }
            Integer part = op == TileOperation.EndParse ? GROUND_PARTS.get(sourceId) : null;
            if (part != null) MAIN.post(() -> { if (!"names".equals(sourceId) || !("winter".equals(base) || "sat".equals(base))) ground += part; });
            if (!PHOTO_SOURCES.contains(sourceId)) return;
            // The close-up photos' big squares far away are answered see-through on the phone (WinterTiles.java): no photo came.
            if (oz < 11 && (sourceId.startsWith("sharp") || "back".equals(sourceId))) return;
            final boolean came;
            if (op == TileOperation.Error) came = false;
            else if (op == TileOperation.LoadFromNetwork || op == TileOperation.LoadFromCache || op == TileOperation.EndParse) came = true;
            else return;
            String k = sourceId + "/" + oz + "/" + x + "/" + y + "/" + wrap;
            if (android.os.Looper.myLooper() == android.os.Looper.getMainLooper()) photos.put(k, came);   // the last news wins
            else MAIN.post(() -> photos.put(k, came));
        });
        mapView.addOnDidFinishRenderingMapListener((fully) -> {
            if (!fully || onReady == null) return;
            // One turn of the main thread first: tile news posted from another thread is in by then.
            MAIN.post(() -> {
                Style st = map.getStyle();
                if (left || onReady == null || st == null || !st.isFullyLoaded()) return;
                if (noPhoto() && photoRetries < 2) {
                    if (photoRetrying) return;
                    photoRetries++;
                    photoRetrying = true;
                    MAIN.postDelayed(() -> {
                        photoRetrying = false;
                        Style now = map.getStyle();
                        if (!left && onReady != null && noPhoto() && now != null && now.isFullyLoaded()) showStyle();
                    }, 2000);
                    return;
                }
                if (noPhoto()) return;   // still none after two tries: not called drawn (the page keeps its flat map)
                Runnable r = onReady;
                onReady = null;
                r.run();
            });
        });
        placeMapMarks();
        if (threeD) {
            map.setMaxPitchPreference(80);
            // New ground fills in over a few frames instead of all in one, with fewer pieces of ground far away: about half
            // the graphics memory zoomed in close (alex's iPhone, 2026-12-21, as TrailMapPlugin.swift: same MapLibre code here).
            map.setTerrainLoadMode(TerrainLoadMode.PERFORMANCE);
            map.setCenterClampedToGround(true);
            // Fewer, coarser squares far from the camera once tilted past 20°, as TrailMapPlugin.swift (the 3D freeze
            // zooming in, alex's iPhone build 348, 2026-12-14: same MapLibre code here).
            map.setTileLodPitchThreshold(Math.toRadians(20));
            map.setTileLodMinRadius(8);   // 3 left the ground nearest you soft (alex, 2026-12): measured as TrailMapPlugin.swift
            map.setTileLodScale(1.5);
            // Rough ground first (heights and photos 4 zoom levels out), so no square lies at sea level or blank while its own
            // come, as TrailMapPlugin.swift (alex's iPhone, 2026-12-22: striped walls and blank ground at Blackcomb).
            map.setPrefetchZoomDelta(4);
        } else {
            map.getUiSettings().setTiltGesturesEnabled(false);
        }
        // hand: the move was made with the fingers (the page stops following the rider then, alex 2026-12-05).
        map.addOnCameraIdleListener(() -> {
            boolean hand = fingerMoving;
            if (fingerMoving) { fingerMoving = false; fingerMovedAt = android.os.SystemClock.uptimeMillis(); }
            if (!left) { JSObject c = camera(); c.put("hand", hand); events.send("moved", c); }
            if (hand && !left) for (NativeLayer f : features) f.rested(this);
        });
        // By finger only: a ride being followed or a Flyover moves all the time, and the page lays its pins out once it stops.
        map.addOnCameraMoveListener(() -> { if (!left && fingerMoving) for (NativeLayer f : features) f.moving(this); });
        // "fingers": a finger starts moving the map. The page stops following the rider right away (Ride mode, alex
        // 2026-12-05: "When I record I still want to be able to look on the map"), so its next fix doesn't pull the map
        // back from under the fingers.
        map.addOnCameraMoveStartedListener((reason) -> {
            if (reason == MapLibreMap.OnCameraMoveStartedListener.REASON_API_GESTURE) {
                if (!fingerMoving && !left) events.send("fingers", new JSObject());
                wantMe = false;   // moved by hand: a My location still waiting no longer pulls the map back
                fingerMoving = true; fingerMovedAt = android.os.SystemClock.uptimeMillis();
            }
        });
        map.addOnMapClickListener(this::tapped);
        // Winter waits for its lists of photo squares (a moment, once a session): Satellite until then.
        if ("winter".equals(base) && !WinterTiles.shared.ready()) { setStyle("sat"); showStyle(); }
        else setStyle(base);
    }

    private void setStyle(String key) {
        if (map == null) return;
        styleAsking = true;
        Style.Builder b = "vector".equals(key) ? new Style.Builder().fromUri("https://tiles.openfreemap.org/styles/liberty")
            : new Style.Builder().fromJson(threeD ? BaseStyles.threeD(key, esri, fr) : BaseStyles.flat(key, esri));
        map.setStyle(b, this::styleLoaded);
    }

    private static final java.util.Set<String> PHOTO_SOURCES = new java.util.HashSet<>(Arrays.asList("esri", "wide", "widejp", "winter", "sharp", "sharpjp", "sat", "osm", "topo", "sumhi", "back"));
    private static final android.os.Handler MAIN = new android.os.Handler(android.os.Looper.getMainLooper());
    private final Map<String, Boolean> photos = new java.util.HashMap<>();
    private boolean noPhoto() { return photos.containsValue(false) && !photos.containsValue(true); }
    // Enough ground in to show 3D (TrailMapPlugin.open): one far-out picture, which covers the view, or four of the closer
    // ones. Only pictures with no see-through parts count; the drawn Map and Topo ("names") only when they are the style.
    private static final Map<String, Integer> GROUND_PARTS = new java.util.HashMap<>();
    static { GROUND_PARTS.put("far", 4); GROUND_PARTS.put("names", 4); for (String k : new String[] { "wide", "widejp", "esri", "sat", "osm", "topo" }) GROUND_PARTS.put(k, 1); }
    private int ground = 0;
    boolean groundIn() { return ground >= 4 && framesDrawn > 0 && styleOk(); }   // (not Satellite standing in for Winter)
    // The one map seen from above (TrailMapPlugin.open) shows once pictures with no see-through parts cover the whole screen,
    // and at least a share (flatIn) of all the pictures asked for has come or failed. In Winter the green summer photo ("esri",
    // "far") doesn't cover: only the far-view winter photo does, or, where there is none (Japan), the summer photo once
    // nearly every winter photo asked for has come (one see-through for "none here" counts, a failed one doesn't).
    private final java.util.Set<String> asked = new java.util.HashSet<>(), came = new java.util.HashSet<>(), failed = new java.util.HashSet<>();   // "source/z/x/y"
    private long askedAt = 0, cameAt = 0;   // when the first of them was asked for, and the last one came
    private void count(String k, TileOperation op) {
        if (onReady == null) return;   // shown already
        if (op == TileOperation.RequestedFromCache || op == TileOperation.RequestedFromNetwork) { if (asked.isEmpty()) askedAt = android.os.SystemClock.elapsedRealtime(); asked.add(k); }
        else if (op == TileOperation.EndParse) { came.add(k); failed.remove(k); cameAt = android.os.SystemClock.elapsedRealtime(); }
        else if (op == TileOperation.Error) failed.add(k);
        else if (op == TileOperation.Cancelled && !came.contains(k)) { asked.remove(k); failed.remove(k); }
    }
    private void countAgain() { ground = 0; asked.clear(); came.clear(); failed.clear(); }
    private boolean covered(String... sources) {
        float w = mapView.getWidth(), h = mapView.getHeight();
        if (w <= 0 || h <= 0) return false;
        for (int i = 0; i < 5; i++) for (int j = 0; j < 7; j++) {
            if (!cameAt(false, w * (i + 0.05f) / 4.1f, h * (j + 0.05f) / 6.1f, sources)) return false;
        }
        return true;
    }
    // Has a picture of one of these sources come at this point of the screen, at any zoom?
    private boolean cameAt(boolean photo, float px, float py, String... sources) {   // photo: a real one, not see-through for "none here"
        LatLng c = map.getProjection().fromScreenLocation(new PointF(px, py));
        double u = (c.getLongitude() + 180) / 360, s = Math.sin(Math.toRadians(c.getLatitude())), v = 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
        for (int z = 0; z <= 22; z++) {
            double n = 1 << z;
            int x = (int) Math.floor((u - Math.floor(u)) * n), y = (int) Math.floor(v * n);
            for (String k : sources) if (came.contains(k + "/" + z + "/" + x + "/" + y) && (!photo || WinterTiles.shared.has(k, z, x, y))) return true;
        }
        return false;
    }
    boolean flatIn() {
        if (map == null || framesDrawn <= 0 || !styleOk() || noPhoto() || (asked.isEmpty() && came.isEmpty())) return false;
        // No signal: only what the phone has saved comes, and MapLibre keeps every other picture waiting for a signal, with no
        // "failed" news. So "the whole screen" or "fully drawn" never came, and the page gave up after 15 s (the "Tough conditions"
        // check, 2026-12-28: 40 saved pictures in, four tries, never shown). Shown once the saved ones are in: a photo or
        // the saved map at the middle of the screen, and no new one for 0.4 s.
        if (!NetworkKind.now(activity).optBoolean("online", true))
            return !came.isEmpty() && android.os.SystemClock.elapsedRealtime() - cameAt >= 400 && cameAt(true, mapView.getWidth() / 2f, mapView.getHeight() / 2f,
                "winter".equals(base) ? new String[] { "wide", "widejp", "winter", "saved" } : "sat".equals(base) ? new String[] { "back", "saved" } : new String[] { "names", base, "saved" });
        int done = 0, snow = 0, snowIn = 0;
        boolean wideToCome = false, pictures = false;
        for (String k : asked) {
            if (came.contains(k) || failed.contains(k)) done++;
            else if (k.startsWith("wide")) wideToCome = true;
            if (k.startsWith(base + "/")) pictures = true;
            if (k.startsWith("winter/") || k.startsWith("sharp")) { snow++; if (came.contains(k)) snowIn++; }
        }
        // When the photos first cover the screen, for the "Native times" line: the next slow opening then says what it waited for.
        boolean photo = "winter".equals(base) || "sat".equals(base);
        if (photo && !timing.has("far") && covered("far", "sat".equals(base) ? "sat" : "esri")) timing.mark("far");
        if ("winter".equals(base) && !timing.has("wide") && covered("wide", "widejp")) timing.mark("wide");
        // Of the pictures asked for: nearly all, or from 0.6 s on half; for the photo styles then only the whole screen covered
        // counts (alex's iPhone 2026-12-28 10:36 PM, Low Power Mode: first picture at 0.28 s, shown at 2.5 to 3.1 s).
        double share = android.os.SystemClock.elapsedRealtime() - askedAt < 600 ? 0.9 : photo ? 0 : 0.5;
        if (done < share * asked.size()) return false;
        if ("sat".equals(base)) return covered("far", "sat");
        // The drawn Map and Topo; or their pictures, when those are asked for (nothing much shows under them).
        if (!"winter".equals(base)) return covered(pictures ? base : "names");
        // The summer photo is needed too: past the border a far-view square with no photo comes see-through.
        return covered("far", "esri") && (covered("wide", "widejp")
            || (done >= 0.5 * asked.size() && !wideToCome && snowIn >= 0.95 * snow));   // no far-view winter photo here (yet): never green summer ground first
    }
    private int photoRetries = 0;
    private boolean photoRetrying = false;

    private void showStyle() {
        styleAsking = true;   // until a style loads (Winter's lists can come first): a sport switch then waits for it
        if (!"winter".equals(base) || WinterTiles.shared.ready()) { setStyle(base); return; }
        winterWait = true;
        WinterTiles.shared.loadQuick(activity, (ok) -> {
            winterWait = false;
            if (left || !"winter".equals(base)) return;
            if (ok) { setStyle("winter"); return; }
            // The lists couldn't come (no connection, no copy kept): back to Satellite.
            base = "sat";
            styleBtn.setText(styleTitle());
            setStyle("sat");
        });
    }

    // A new style has no trails: they're added again on top of it.
    private void styleLoaded(Style style) {
        if (left) return;
        // (Satellite standing in while Skiing's Winter lists come is not the style asked for: not timed as it)
        if (!winterWait) { styleAsking = false; timing.mark("style"); }
        photos.clear();   // the photos' news from here on are this style's
        countAgain();
        dashLayers.clear();
        style.addSource(new GeoJsonSource("tf-lines", lines));
        style.addSource(new GeoJsonSource("tf-dots", dots));
        // The ground is draped over the heights (a little taller than life, like the web 3D map).
        if (threeD && style.getSource("dem") != null) style.setTerrain(new Terrain("dem", 1.15f));
        if (threeD) NativeAirCable.addSky(style);
        // Filled areas (native-map.js: polygons with fc, fa), see-through as on the flat map, under every trail line.
        put(style, new FillLayer("tf-fill", "tf-lines").withFilter(all(has("fa"), gt(get("fa"), literal(0)))).withProperties(
            PropertyFactory.fillColor(toColor(get("fc"))),
            PropertyFactory.fillOpacity(get("fa")),
            PropertyFactory.fillAntialias(false)));
        put(style, line("tf-line", ""));
        CircleLayer dot = new CircleLayer("tf-dots", "tf-dots").withProperties(
            PropertyFactory.circleRadius(get("r")),
            PropertyFactory.circleColor(toColor(get("f"))),
            PropertyFactory.circleOpacity(get("fo")),
            PropertyFactory.circleStrokeColor(toColor(get("c"))),
            PropertyFactory.circleStrokeWidth(get("w")));
        put(style, dot);
        if (threeD) {
            // Trail and route names along their lines, in the line's colour (the web 3D map's trail-names); lb: the
            // line's own label only (native-map.js), never a tooltip like "Unnamed trail".
            SymbolLayer label = new SymbolLayer("tf-names", "tf-lines")
                .withFilter(all(has("lb"), neq(get("lb"), literal(""))))
                .withProperties(
                    PropertyFactory.textField(get("lb")),
                    PropertyFactory.textOpacity(get("o")),
                    PropertyFactory.textFont(new String[] { "Noto Sans Bold" }),
                    PropertyFactory.symbolPlacement(Property.SYMBOL_PLACEMENT_LINE),
                    PropertyFactory.textSize(interpolate(linear(), zoom(), stop(12, 11.5f), stop(15, 13.5f))),
                    PropertyFactory.textColor(toColor(get("c"))),
                    PropertyFactory.textHaloColor(Color.WHITE),
                    PropertyFactory.textHaloWidth(1.8f));
            label.setMinZoom(12);
            put(style, label);
        }
        addDashLayers(style);
        for (NativeLayer f : features) { try { f.added(style, this); } catch (Exception ignored) {} }
        showMe(style);
        followWanted();
    }
    // 3D opens flat where the flat map was, then tilts in (as the web 3D map does), once it shows (TrailMapPlugin.open).
    void tiltIn() {
        if (!threeD || tilted || left || map == null) return;
        tilted = true;
        map.animateCamera(CameraUpdateFactory.tiltTo(TILT), 1200);
    }
    // A feature that sets the camera itself first (a Flyover): no tilt in after it.
    void noTiltIn() { tilted = true; }
    // Tips the map to this pitch in place (the one map's 3D and 2D, applyUnder "tilt"): a full tilt in 1.2 s, part of one less.
    void pitchTo(double to) {
        if (!threeD || left || map == null) return;
        tilted = true;
        double from = map.getCameraPosition().tilt;
        int ms = (int) Math.max(350, 1200 * Math.abs(to - from) / TILT);
        if (Math.abs(to - from) < 0.5) { JSObject c = camera(); c.put("hand", false); events.send("moved", c); return; }
        map.animateCamera(CameraUpdateFactory.tiltTo(to), ms);
    }
    // The first frame of the same spot as the page's flat map, in the loaded style (open() then shows this screen).
    Runnable onReady;
    // Frames this map has drawn (as the iPhone's): none a while after opening, the page goes back to its own flat map.
    int framesDrawn = 0;
    // Where the time goes before the map is drawn, at open and after a sport switch (NativeTiming.java).
    final NativeTiming.Clock timing = new NativeTiming.Clock();
    // openTiming: the open's frame and full still to come; switchWaiting: a sport switch's (with switchStyle: its new
    // style still loading when it started). appliedRound: the newest trails sent are on the map (setTrails).
    // styleAsking: a style asked for and not loaded yet (Winter's lists can come first).
    private int switchRound = 0, appliedRound = 0;
    private boolean openTiming = true, switchWaiting = false, switchStyle = false, styleAsking = false;
    private boolean winterWait = false;   // Skiing's Winter lists still coming (Satellite stands in)
    private int switchId = 0;
    private boolean styleOk() { Style st = map == null ? null : map.getStyle(); return st != null && st.isFullyLoaded() && !styleAsking && !winterWait; }
    // The open has answered: its times were read (open()), nothing more to time until a sport switch.
    void openAnswered() { if (openTiming) { openTiming = false; timing.stop(); } }
    // A frame: the open's first frame and its first with everything in (fully rendered, on its loaded style), or a sport
    // switch's, once its trails are on the map (and its new style, when one was loading).
    private void timedFrame(boolean fully) {
        if (openTiming) {
            timing.mark("frame");
            if (fully && styleOk()) { timing.mark("full"); openTiming = false; }
            return;
        }
        if (!switchWaiting || !timing.has("trails") || (switchStyle && !timing.has("style"))) return;
        timing.mark("frame");
        if (!fully || !styleOk()) return;
        timing.mark("full");
        switchWaiting = false;
        timing.stop();
        JSObject r = timing.snapshot();
        r.put("n", switchId);
        send("drawnTimes", r);
    }
    // A sport switch: the page sends "timing" once it has sent the new sport's style and first trails (native-map.js
    // switchMark). "drawnTimes" comes with the first frame with all of them in, or after 10 s with what came by then (late).
    private void timeSwitch(int id) {
        switchId = id;
        final int round = ++switchRound;
        openTiming = false;
        timing.start("switch");
        switchWaiting = true;
        switchStyle = !styleOk();
        if (appliedRound == trailRound) timing.mark("trails");   // nothing still being worked out: the trails sent are in
        if (map != null) map.triggerRepaint();   // a frame, even when nothing changed
        MAIN.postDelayed(() -> {
            if (left || destroyed || !switchWaiting || switchRound != round) return;
            switchWaiting = false;
            timing.stop();
            JSObject r = timing.snapshot();
            r.put("late", true);
            r.put("n", switchId);
            send("drawnTimes", r);
        }, 10000);
    }
    // Stands in for a map that draws nothing (black over the map, no frame counted), as alex's iPhone did 2026-11-27 in
    // Low Power Mode: the "Low power 3D" test (.github/workflows/low-power.yml) turns it on from the computer with
    // "adb shell settings put global tf_test_nodraw 1" (no app can write that setting). Debuggable (test) builds only.
    private boolean testNoDraw = false;
    static boolean testNoDraw(Activity a) {
        return (a.getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0
            && "1".equals(android.provider.Settings.Global.getString(a.getContentResolver(), "tf_test_nodraw"));
    }

    // In 3D the trails go just under the place names, so names stay readable over them.
    private void put(Style style, Layer l) {
        if (threeD && style.getLayer(BaseStyles.FIRST_NAME_LAYER) != null) style.addLayerBelow(l, BaseStyles.FIRST_NAME_LAYER);
        else style.addLayer(l);
    }

    private LineLayer line(String id, String dash) {
        LineLayer l = new LineLayer(id, "tf-lines").withFilter(eq(get("d"), literal(dash)));
        l.setProperties(
            PropertyFactory.lineColor(toColor(get("c"))),
            PropertyFactory.lineWidth(get("w")),
            PropertyFactory.lineOpacity(get("o")),
            PropertyFactory.lineCap(Property.LINE_CAP_ROUND),
            PropertyFactory.lineJoin(Property.LINE_JOIN_ROUND));
        if (!dash.isEmpty()) {
            List<Float> parts = new ArrayList<>();
            for (String p : dash.split(",")) { try { parts.add(Float.parseFloat(p)); } catch (NumberFormatException ignored) {} }
            if (parts.size() >= 2) l.setProperties(PropertyFactory.lineDasharray(parts.toArray(new Float[0])));
        }
        return l;
    }

    // One layer per dash pattern (MapLibre can't take the pattern from each line), under the dots.
    private void addDashLayers(Style style) {
        if (style == null || !style.isFullyLoaded() || style.getLayer("tf-dots") == null) return;
        for (String d : dashKeys) {
            if (d.isEmpty()) continue;
            String id = "tf-dash:" + d;
            if (dashLayers.contains(id)) continue;
            dashLayers.add(id);
            LineLayer l = line(id, d);
            if (threeD && d.startsWith("0,")) {
                LineLayer band = new LineLayer("tf-band:" + d, "tf-lines").withFilter(eq(get("d"), literal(d)));
                band.setProperties(
                    PropertyFactory.lineColor(Color.rgb(20, 32, 26)),   // #14201a
                    PropertyFactory.lineWidth(sum(product(get("w"), literal(DOT_GROW)), literal(DOT_BAND))),
                    PropertyFactory.lineOpacity(product(get("o"), literal(0.55f))),
                    PropertyFactory.lineCap(Property.LINE_CAP_ROUND),
                    PropertyFactory.lineJoin(Property.LINE_JOIN_ROUND));
                style.addLayerBelow(band, "tf-dots");
                l.setProperties(PropertyFactory.lineWidth(product(get("w"), literal(DOT_GROW))));
            }
            style.addLayerBelow(l, "tf-dots");
        }
        if (focusFade) applyFocus(style);
    }
    // A trail's card open on the page: the lines it marks (fz: 1) at 0.6 of their opacity, their fills and names too, as
    // the flat map fades its trail panes (NativeFocus.java). Off: as sent.
    private boolean focusFade = false;
    private Expression faded(Expression base) {
        return focusFade ? product(base, Expression.switchCase(eq(get("fz"), literal(1)), literal(0.6f), literal(1f))) : base;
    }
    private void applyFocus(Style style) {
        if (style == null || !style.isFullyLoaded()) return;
        Layer f = style.getLayer("tf-fill");
        if (f != null) f.setProperties(PropertyFactory.fillOpacity(faded(get("fa"))));
        Layer n = style.getLayer("tf-names");
        if (n != null) n.setProperties(PropertyFactory.textOpacity(faded(get("o"))));
        List<String> ids = new ArrayList<>();
        ids.add("tf-line");
        ids.addAll(dashLayers);
        for (String id : ids) { Layer l = style.getLayer(id); if (l != null) l.setProperties(PropertyFactory.lineOpacity(faded(get("o")))); }
        for (String id : dashLayers) {
            if (!id.startsWith("tf-dash:")) continue;
            Layer b = style.getLayer("tf-band:" + id.substring(8));
            if (b != null) b.setProperties(PropertyFactory.lineOpacity(faded(product(get("o"), literal(0.55f)))));
        }
    }

    // ---------- the trails ----------
    // The whole text (older pages), or only what changed on top of what this screen has (NativeTrailDiff.java).
    // The changes and the whole text they make are worked out on the store's own thread (one at a time, in the order
    // sent), so a small change never copies the whole of it on the screen's thread; only the newest is shown.
    private final NativeTrailDiff.Store store = new NativeTrailDiff.Store();
    private int trailRound = 0;
    void setTrails(NativeTrailDiff.Sent t) {
        if (!t.diff) { store.forget(); appliedRound = ++trailRound; setData(t.lines, t.dots, t.dashes); return; }
        int round = ++trailRound;
        store.apply(t, (lines, dots) -> activity.runOnUiThread(() -> { if (round == trailRound && !left) { appliedRound = round; setData(lines, dots, t.dashes); } }));
    }
    private void setData(String lines, String dots, String dashes) {
        this.lines = lines == null || lines.isEmpty() ? EMPTY : lines;
        this.dots = dots == null || dots.isEmpty() ? EMPTY : dots;
        if (switchWaiting) timing.mark("trails");
        dashKeys = new ArrayList<>();
        if (dashes != null) for (String d : dashes.split("\\|")) if (!d.isEmpty()) dashKeys.add(d);
        Style style = map == null ? null : map.getStyle();
        if (style == null || !style.isFullyLoaded()) return;
        GeoJsonSource l = style.getSourceAs("tf-lines"), d = style.getSourceAs("tf-dots");
        if (l != null) l.setGeoJson(this.lines);
        if (d != null) d.setGeoJson(this.dots);
        addDashLayers(style);
    }

    // ---------- the native 3D features (NativeLayers.java) ----------
    void setLayer(String key, String data) {
        if ("base".equals(key)) { setBase(data); return; }
        if ("focus".equals(key)) { boolean on = "1".equals(data); if (on != focusFade) { focusFade = on; applyFocus(map == null ? null : map.getStyle()); } return; }   // NativeFocus.java
        if ("timing".equals(key)) { if (data.startsWith("switch")) { int n = 0; try { n = Integer.parseInt(data.substring(Math.min(7, data.length()))); } catch (NumberFormatException ignored) {} timeSwitch(n); } return; }   // NativeTiming.java ("switch:n")
        // The page's drawn Map and Topo came (map-style.js loaded after the screen opened): shown at once if on.
        // ("" : it came with a new open() while this screen showed.)
        if ("drawn".equals(key)) { if ((data.isEmpty() || BaseStyles.setDrawn(data)) && ("osm".equals(base) || "topo".equals(base))) setStyle(base); return; }
        if ("layers".equals(key)) { layersAsked = false; return; }   // the page opens its Layers over this screen (layersTapped)
        if ("under".equals(key)) { applyUnder(data); return; }
        for (NativeLayer f : features) {
            if (!f.key().equals(key)) continue;
            Style style = map == null ? null : map.getStyle();
            try { f.setData(data, style != null && style.isFullyLoaded() ? style : null); } catch (Exception ignored) {}
        }
    }
    static List<String> featureKeys() {
        List<String> out = new ArrayList<>();
        // (the air cable only when its own library loaded: otherwise the page keeps sending the lifts' raised blocks)
        for (NativeLayer f : NativeLayers.make()) if (!(f instanceof NativeAirCable) || NativeAirCable.ready()) out.add(f.key());
        return out;
    }
    // The lowest trail layer: a feature drawn under the trails adds its layers below this one. The filled areas
    // (tf-fill, added with tf-line) count: they stay over ground pictures and radar, as the flat map's areas do.
    String trailsBottomLayer() { return "tf-fill"; }
    MapLibreMap mapLibre() { return map; }
    // Where a feature's own labels go: the screen inside the phone's bars (its children are laid out by gravity).
    FrameLayout mapArea() { return area; }
    // Top left, under the radar and smoke captions (NativeOverlay rows 0-1): the ground keys, then the avalanche card.
    private LinearLayout infoColumn;
    LinearLayout infoColumn() {
        if (infoColumn == null) {
            infoColumn = new LinearLayout(activity);
            infoColumn.setOrientation(LinearLayout.VERTICAL);
            FrameLayout.LayoutParams at = new FrameLayout.LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT, Gravity.TOP | Gravity.START);
            at.setMargins(dp(12), dp(148), dp(12), 0);
            area.addView(infoColumn, at);
        }
        return infoColumn;
    }
    void watchTouches(TouchWatcher w) { if (!watchers.contains(w)) watchers.add(w); }
    // A feature's own drawing over the whole map, under the buttons (it lets every touch through).
    void addOverMap(View v) { addView(v, indexOfChild(area), new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT)); }
    // A feature's own card: the same card as a trail's, with Details coming back to the page ("closed" then carries
    // feature: key and open: the feature's own number). details: false for a feature with nothing more to open.
    void showFeatureCard(String name, String sub, String colour, int open, LatLng at, String key, boolean details) {
        cardDetails.setVisibility(details ? VISIBLE : GONE);
        picked = open;
        pickedAt = at;
        pickedFeature = key;
        cardName.setText(name);
        cardSub.setText(sub == null ? "" : sub);
        cardSub.setVisibility(sub == null || sub.isEmpty() ? GONE : VISIBLE);
        cardSwatch.setBackground(round(colour(colour, Color.GRAY), 4));
        card.setVisibility(VISIBLE);
        cardSaid(true);
        // Under the page, a tapped webcam, pin or stop opens its page right away, with no small card first (alex
        // 2026-11-22: "Just open the page"). One with no details keeps its card.
        if (under && details) leave(true, false, null);
    }
    // A feature's own button, top right across from Back; added once, kept across style changes.
    void addToolButton(String title, Runnable handler) {
        TextView b = pill(title, (v) -> handler.run());
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        p.bottomMargin = dp(8);
        toolStack.addView(b, p);
    }
    // Events from a feature to the page (its native-xxx.js listens with TrailMap.addListener).
    void send(String name, JSObject data) { if (!left) events.send(name, data); }
    // The camera flies to a box (a searched place), a little less tilted in 3D.
    void fly(LatLng sw, LatLng ne) {
        if (map == null) return;
        stopFollowingMe();
        CameraPosition c = map.getCameraForLatLngBounds(LatLngBounds.from(ne.getLatitude(), ne.getLongitude(), sw.getLatitude(), sw.getLongitude()),
            new int[] { dp(30), dp(90), dp(30), dp(110) });
        if (c == null) return;
        if (threeD) c = new CameraPosition.Builder(c).tilt(55).build();
        map.animateCamera(CameraUpdateFactory.newCameraPosition(c), 1600);
    }

    // ---------- taps ----------
    // A tap on a trail or a dot shows its card; a tap anywhere else closes it. Dots win: they sit on the trails.
    // A move by finger, going on or just ended: a tap then is part of moving the map (a short drag also read as a tap,
    // a touch that stops a fling), not a tap on what's there (alex 2026-11-22: "When you navigate on the map often the
    // page pops up").
    private boolean fingerMoving = false;
    private long fingerMovedAt = 0;
    private boolean tapped(LatLng point) {
        if (map == null || left) return false;
        if (fingerMoving || android.os.SystemClock.uptimeMillis() - fingerMovedAt < 300) return true;   // eaten, nothing opens
        PointF p = lastTouch != null && android.os.SystemClock.uptimeMillis() - lastTouchAt < 1000 ? lastTouch : map.getProjection().toScreenLocation(point);
        float r = dp(22);
        RectF box = new RectF(p.x - r, p.y - r, p.x + r, p.y + r);
        pickedAt = point;
        for (NativeLayer f : features) f.tapBegan(this);
        List<String> trailIds = new ArrayList<>();
        trailIds.add("tf-line");
        trailIds.addAll(dashLayers);
        // A tool that's on (planning, measuring) takes the tap first, with the trail under it.
        boolean tools = false;
        for (NativeLayer f : features) if (f.wantsTaps()) tools = true;
        if (tools) {
            int trail = -1;
            for (Feature f : map.queryRenderedFeatures(box, trailIds.toArray(new String[0]))) { int i = num(f, "i"); if (i >= 0) { trail = i; break; } }
            for (NativeLayer f : features) if (f.wantsTaps() && f.mapTapped(point, trail, this)) return true;
        }
        // A feature's own layers first (icons sit over the trails).
        for (NativeLayer f : features) {
            if (f.tapLayers().isEmpty()) continue;
            List<Feature> hit = map.queryRenderedFeatures(box, f.tapLayers().toArray(new String[0]));
            if (!hit.isEmpty() && f.tapped(hit.get(0), this)) return true;
        }
        List<String> ids = new ArrayList<>(trailIds);
        ids.add("tf-dots");
        if (map.getStyle() != null && map.getStyle().getLayer("tf-air") != null) ids.add("tf-air");   // lifts in the air (NativeAirLifts.java)
        Feature dot = null, numbered = null, any = null;
        for (Feature f : map.queryRenderedFeatures(box, ids.toArray(new String[0]))) {
            boolean named = num(f, "i") >= 0 || !str(f, "n").isEmpty();
            if (!named) continue;
            if (dot == null && f.geometry() instanceof Point) dot = f;
            if (numbered == null && num(f, "i") >= 0) numbered = f;
            if (any == null) any = f;
        }
        // Beside every trail and dot: a feature's own card for that spot (a slope's avalanche card, NativeAvalanche).
        if (any == null) for (NativeLayer f : features) if (f.emptyTap(point, this)) { showCard(null); return true; }
        if (under) {
            // The page's own card, as a tap on its flat map there (or none: the page closes what it had open).
            showCard(null);
            Feature f = dot != null ? dot : numbered != null ? numbered : any;
            JSObject e = new JSObject();
            e.put("open", f == null ? -1 : num(f, "i"));
            e.put("tapLat", point.getLatitude());
            e.put("tapLon", point.getLongitude());
            float d = getResources().getDisplayMetrics().density;   // where on the screen, in the page's CSS pixels
            e.put("x", (p.x + mapView.getLeft() + getLeft()) / d);
            e.put("y", (p.y + mapView.getTop() + getTop()) / d);
            events.send("tap", e);
            return true;
        }
        showCard(dot != null ? dot : numbered != null ? numbered : any);
        return true;
    }

    private void showCard(Feature f) {
        pickedFeature = null;
        cardSub.setVisibility(GONE);
        cardDetails.setVisibility(VISIBLE);
        if (f == null) { picked = -1; card.setVisibility(GONE); cardSaid(false); return; }
        picked = num(f, "i");
        String name = noEmoji(str(f, "n"));
        cardName.setText(name.isEmpty() ? tr("Unnamed trail") : name);
        String c = f.geometry() instanceof Point ? str(f, "f") : str(f, "c");
        cardSwatch.setBackground(round(colour(c, Color.GRAY), 4));
        card.setVisibility(VISIBLE);
        cardSaid(true);
    }
    // Under the page: whether this map's own card shows ("card" { up }), so the page's Back closes it first on the one map,
    // where Back otherwise goes on as on the flat map (native-map.js backOut).
    private boolean cardWas = false;
    private void cardSaid(boolean up) {
        if (!under || up == cardWas) return;
        cardWas = up;
        JSObject e = new JSObject();
        e.put("up", up);
        send("card", e);
    }
    void hideCard() { showCard(null); }
    boolean cardShown() { return card.getVisibility() == VISIBLE; }

    static int num(Feature f, String k) {
        try { return f.hasProperty(k) && f.getProperty(k).isJsonPrimitive() ? f.getNumberProperty(k).intValue() : -1; } catch (Exception e) { return -1; }
    }
    static String str(Feature f, String k) {
        try { return f.hasProperty(k) && f.getProperty(k).isJsonPrimitive() ? f.getStringProperty(k) : ""; } catch (Exception e) { return ""; }
    }
    // "#rgb", "#rrggbb" (the colours the page uses); anything else is the fallback.
    static int colour(String s, int fallback) {
        if (s == null) return fallback;
        String h = s.trim();
        if (!h.startsWith("#")) return fallback;
        h = h.substring(1);
        if (h.length() == 3) h = "" + h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
        if (h.length() != 6) return fallback;
        try { return 0xff000000 | Integer.parseInt(h, 16); } catch (NumberFormatException e) { return fallback; }
    }

    // ---------- buttons ----------
    private String styleTitle() {
        for (String[] s : styles()) if (s[0].equals(base)) return tr(s[1]);
        return tr("Map");
    }
    private List<String[]> styles() {
        List<String[]> out = new ArrayList<>();
        if (threeD && winter) out.add(new String[] { "winter", "Winter" });
        out.addAll(Arrays.asList(threeD ? THREE_D : FLAT));
        return out;
    }
    private static boolean listed(String[][] list, String key) {
        for (String[] s : list) if (s[0].equals(key)) return true;
        return false;
    }
    private void nextStyle() {
        List<String[]> all = styles();
        int i = 0;
        for (int k = 0; k < all.size(); k++) if (all.get(k)[0].equals(base)) i = k;
        base = all.get((i + 1) % all.size())[0];
        styleBtn.setText(styleTitle());
        showStyle();
    }
    // The page's map style, picked in its Layers: the same style here when it has it (as the iPhone's setBase).
    private void setBase(String b) {
        String k = "sathybrid".equals(b) ? "sat" : "advtopo".equals(b) ? "vector"
            : Arrays.asList("cyclosm", "hot", "voyager", "osmde", "osmfr").contains(b) ? "osm" : b;
        if (k == null || k.equals(base)) return;
        boolean known = false;
        for (String[] s : styles()) if (s[0].equals(k)) known = true;
        if (!known) return;
        base = k;
        styleBtn.setText(styleTitle());
        showStyle();
    }

    // You on the map (when the app may use the location), and "Me" follows you.
    private boolean mayLocate() {
        return ContextCompat.checkSelfPermission(activity, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            || ContextCompat.checkSelfPermission(activity, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }
    @SuppressLint("MissingPermission")
    private void showMe(Style style) {
        if (located || map == null || !mayLocate()) return;
        try {
            LocationComponent lc = map.getLocationComponent();
            lc.activateLocationComponent(LocationComponentActivationOptions.builder(activity, style).build());
            lc.setLocationComponentEnabled(true);
            lc.setRenderMode(RenderMode.NORMAL);
            located = true;
        } catch (Exception ignored) {}
    }
    private void locate() {
        if (map == null) return;
        Style style = map.getStyle();
        if (!located && style != null && style.isFullyLoaded()) showMe(style);
        wantMe = !located;
        if (!located) return;
        LocationComponent lc = map.getLocationComponent();
        lc.setCameraMode(lc.getCameraMode() == CameraMode.NONE ? CameraMode.TRACKING : CameraMode.NONE);
    }
    // My location tapped before the location was allowed, or before the map was ready: follows you once it can, unless the
    // map was moved since (wantMe).
    private void followWanted() {
        if (!wantMe || map == null) return;
        Style style = map.getStyle();
        if (!located && style != null && style.isFullyLoaded()) showMe(style);
        if (!located) return;
        wantMe = false;
        map.getLocationComponent().setCameraMode(CameraMode.TRACKING);
    }
    // A tool follows you: "heading" turns the map with you, "follow" keeps you in the middle, anything else stops.
    void followUser(String how) {
        if (map == null) return;
        Style style = map.getStyle();
        boolean on = "heading".equals(how) || "follow".equals(how);
        if (on && !located && style != null && style.isFullyLoaded()) showMe(style);
        if (!located) return;
        try {
            map.getLocationComponent().setCameraMode("heading".equals(how) ? CameraMode.TRACKING_COMPASS : on ? CameraMode.TRACKING : CameraMode.NONE);
        } catch (Exception ignored) {}
    }
    void stopFollowingMe() {
        wantMe = false;
        if (located && map != null) { try { map.getLocationComponent().setCameraMode(CameraMode.NONE); } catch (Exception ignored) {} }
    }

    // Layers (as on the iPhone, TrailMapPlugin.swift layersTapped): the page opens its own Layers over this screen, which
    // steps aside until Layers closes (NativeTools.java "cover") and comes back as it was. Before this (MTB bug hunt E5,
    // 2026-12-18) Android's Layers left native 3D for the flat map and nothing reopened it. A page from before this (no
    // answer within 1.5 s): the old way, back to the page with its Layers.
    private boolean layersAsked = false;
    private void layersTapped() {
        if (left) return;
        layersAsked = true;
        send("layers", new JSObject());
        MAIN.postDelayed(() -> {
            if (!layersAsked || left || destroyed) return;
            layersAsked = false;
            leave(false, true, null);
        }, 1500);
    }

    // ---------- leaving ----------
    // extra: a feature's own keys for the page ("closed").
    void leave(boolean details, boolean layers, Map<String, Object> extra) {
        if (left) return;
        // Under the page, Details (a card's, or a feature's own link such as the avalanche card's full forecast) opens on
        // the page over this map, which stays.
        if (under && (details || (extra != null && !extra.isEmpty()))) {
            JSObject e = camera();
            e.put("details", details && card.getVisibility() == VISIBLE && cardDetails.getVisibility() == VISIBLE);
            if (extra != null) for (Map.Entry<String, Object> x : extra.entrySet()) e.put(x.getKey(), x.getValue());
            e.put("open", picked);
            e.put("tapLat", pickedAt.getLatitude());
            e.put("tapLon", pickedAt.getLongitude());
            if (pickedFeature != null && e.getBool("details")) e.put("feature", pickedFeature);
            events.send("details", e);
            showCard(null);
            return;
        }
        left = true;
        WinterTiles.shared.offChanged(listsChanged);
        JSObject e = camera();
        e.put("details", details && card.getVisibility() == VISIBLE && cardDetails.getVisibility() == VISIBLE);
        e.put("layers", layers);
        if (extra != null) for (Map.Entry<String, Object> x : extra.entrySet()) e.put(x.getKey(), x.getValue());
        e.put("open", picked);
        e.put("tapLat", pickedAt.getLatitude());
        e.put("tapLon", pickedAt.getLongitude());
        if (pickedFeature != null && e.getBool("details")) e.put("feature", pickedFeature);
        events.send("closed", e);
        animate().alpha(0).setDuration(200).withEndAction(this::destroy).start();
    }
    boolean isLeft() { return left; }

    // This map is at the place the page asks for already, and not following you.
    private boolean isAt(org.json.JSONObject cam) throws org.json.JSONException {
        CameraPosition now = map.getCameraPosition();
        if (now.target == null || (located && map.getLocationComponent().getCameraMode() != CameraMode.NONE)) return false;
        return Math.abs(now.target.getLatitude() - cam.getDouble("lat")) < 1e-5 && Math.abs(now.target.getLongitude() - cam.getDouble("lon")) < 1e-5
            && Math.abs(now.zoom - cam.getDouble("zoom")) < 0.01 && Math.abs(now.bearing - cam.optDouble("bearing", now.bearing)) < 0.1;
    }

    // The page's grid: { s: cell size (dp), c: columns, r: rows, m: "0101…" row by row (1: map), t, b: its rows of
    // buttons from the top and bottom (dp), cam: { lat, lon, zoom, bearing } where the page moved its map (a search, a card),
    // me: true (the page's My location: follow you), back: true (Back with nothing of the page's open) }.
    void applyUnder(String json) {
        if (!under) return;
        try {
            org.json.JSONObject o = new org.json.JSONObject(json);
            if (o.has("m") && o.optInt("c") > 0 && o.optInt("r") > 0) {
                String m = o.optString("m");
                byte[] bits = new byte[m.length()];
                for (int i = 0; i < bits.length; i++) bits[i] = (byte) (m.charAt(i) == '1' ? 1 : 0);
                maskCell = (float) o.optDouble("s", 10); maskCols = o.optInt("c"); maskRows = o.optInt("r"); maskBits = bits;
            }
            if (o.has("t") && o.has("b")) {
                int t = dp((int) Math.round(o.optDouble("t"))), b = dp((int) Math.round(o.optDouble("b")));
                if (t != uiTop || b != uiBottom) { uiTop = t; uiBottom = b; padArea(); }
            }
            org.json.JSONObject cam = o.optJSONObject("cam");
            // The page's 3D / 2D button on the one map: tips this map up into 3D or down to straight above, at the spot
            // asked (cam) when there is one (a tour shown in 3D), in one move.
            if (o.has("tilt") && map != null && !left) {
                double to = o.optBoolean("tilt") ? TILT : 0;
                if (cam == null) { pitchTo(to); }
                else {
                    stopFollowingMe();
                    tilted = true;
                    CameraPosition.Builder c = new CameraPosition.Builder(map.getCameraPosition())
                        .target(new LatLng(cam.getDouble("lat"), cam.getDouble("lon"))).zoom(cam.getDouble("zoom")).tilt(to);
                    map.animateCamera(CameraUpdateFactory.newCameraPosition(c.build()), 1200);
                }
                cam = null;
            }
            // Sent again as this map opens (native-map.js sentWaiting) and there already: the tilt that has started goes on.
            if (cam != null && map != null && !left && !isAt(cam)) {
                stopFollowingMe();
                CameraPosition now = map.getCameraPosition();
                CameraPosition.Builder c = new CameraPosition.Builder(now)
                    .target(new LatLng(cam.getDouble("lat"), cam.getDouble("lon"))).zoom(cam.getDouble("zoom"));
                if (cam.has("bearing")) c.bearing(cam.getDouble("bearing"));
                // Not shown yet (open() waits for ground), or not tilted in yet: straight there. Ground is counted again if
                // that's another place, or much further out.
                if (onReady != null && (cam.getDouble("zoom") < now.zoom - 1
                    || !map.getProjection().getVisibleRegion().latLngBounds.contains(new LatLng(cam.getDouble("lat"), cam.getDouble("lon"))))) countAgain();
                if (onReady != null || !tilted) map.moveCamera(CameraUpdateFactory.newCameraPosition(c.build()));
                else map.animateCamera(CameraUpdateFactory.newCameraPosition(c.build()), 600);
            }
            if (o.optBoolean("me") && map != null && !left) locate();   // the page's My location: follow you   // the page's My location: follow you
            if (o.optBoolean("meAllowed") && !left) followWanted();   // allowed just now, from that same tap: follow too
            if (o.optBoolean("back") && !left) { if (cardShown()) hideCard(); else leave(false, false, null); }   // Back
        } catch (Exception ignored) {}
    }
    // Whether the page shows nothing of its own at this point (in the web view's px): the map's touch.
    boolean mapTakes(float x, float y) {
        float d = getResources().getDisplayMetrics().density;
        if (maskCell <= 0 || maskBits.length == 0) { float h = getHeight() / d, yy = y / d; return yy > 110 && yy < h - 170; }
        int c = (int) (x / d / maskCell), r = (int) (y / d / maskCell);
        if (c < 0 || r < 0 || c >= maskCols || r >= maskRows || r * maskCols + c >= maskBits.length) return false;
        return maskBits[r * maskCols + c] == 1;
    }

    private JSObject camera() {
        JSObject o = new JSObject();
        if (map == null) {
            o.put("lat", start.getLatitude()); o.put("lon", start.getLongitude()); o.put("zoom", startZoom); o.put("bearing", startBearing);
            return o;
        }
        CameraPosition c = map.getCameraPosition();
        o.put("lat", c.target != null ? c.target.getLatitude() : start.getLatitude());
        o.put("lon", c.target != null ? c.target.getLongitude() : start.getLongitude());
        o.put("zoom", c.zoom);
        o.put("pitch", c.tilt);
        o.put("bearing", c.bearing);
        return o;
    }

    // ---------- the app's comings and goings (TrailMapPlugin passes them on) ----------
    void onStart() { if (!destroyed) mapView.onStart(); }
    void onResume() { if (!destroyed) { mapView.onResume(); MAIN.postDelayed(this::redraw, 500); } }
    void onPause() { if (!destroyed) mapView.onPause(); }
    void onStop() { if (!destroyed) mapView.onStop(); }
    private boolean destroyed = false;
    private android.content.ComponentCallbacks2 memory;
    private void memoryLow() {
        MAIN.post(() -> {
            if (left || destroyed || map == null) return;
            JSObject e = new JSObject();
            e.put("free", AppHealth.freeMB(activity));
            events.send("memoryLow", e);
            MAIN.postDelayed(this::redraw, 500);
        });
    }
    // As the iPhone's backOnScreen(): one new frame asked for; none in 3 s, the style is loaded again (once a visit);
    // still none 5 s later, the page shows its own flat map with a note ("notDrawn"). One check at a time. Also on
    // resume: Android 14 and later no longer tell an app on screen that memory is short.
    private boolean redrawing = false, redrawReloaded = false;
    // One more frame, for a layer that draws itself (NativeAirCable: new lifts).
    void repaint() { if (map != null && !destroyed) map.triggerRepaint(); }
    void redraw() {
        if (left || destroyed || map == null || redrawing) return;
        redrawing = true;
        final int drawn = framesDrawn;
        map.triggerRepaint();
        MAIN.postDelayed(() -> {
            if (left || destroyed || framesDrawn != drawn || !isShown() || redrawReloaded) { redrawing = false; return; }
            redrawReloaded = true;
            showStyle();
            final int again = framesDrawn;
            MAIN.postDelayed(() -> {
                redrawing = false;
                if (left || destroyed || framesDrawn != again || !isShown()) return;
                android.os.PowerManager pm = (android.os.PowerManager) activity.getSystemService(android.content.Context.POWER_SERVICE);
                JSObject d = new JSObject();
                d.put("lowPower", pm != null && pm.isPowerSaveMode());
                events.send("notDrawn", d);
            }, 5000);
        }, 3000);
    }
    void destroy() {
        if (destroyed) return;
        destroyed = true;
        if (memory != null) { try { activity.getApplicationContext().unregisterComponentCallbacks(memory); } catch (Exception ignored) {} memory = null; }
        try {
            if (located && map != null) map.getLocationComponent().setLocationComponentEnabled(false);
        } catch (Exception ignored) {}
        mapView.onPause();
        mapView.onStop();
        mapView.onDestroy();
        if (getParent() instanceof android.view.ViewGroup) ((android.view.ViewGroup) getParent()).removeView(this);
    }

    // ---------- looks ----------
    int dp(float v) { return Math.round(v * getResources().getDisplayMetrics().density); }
    private GradientDrawable round(int colour, float radiusDp) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(colour);
        g.setCornerRadius(dp(radiusDp));
        return g;
    }
    // The screen's own words in Canadian French when the app is in French (MTB bug hunt 2026-12-15, N1: French phones
    // saw "← Back", "Details ›", "Unnamed trail" and the style names in English). The same words as the page's French.
    private static final java.util.Map<String, String> FR_WORDS = new java.util.HashMap<>();
    static {
        String[][] w = { { "← Back", "← Retour" }, { "◎ Me", "◎ Moi" }, { "Layers", "Couches" }, { "Details ›", "Détails ›" },
            { "Unnamed trail", "Sentier sans nom" }, { "Map", "Carte" }, { "Topo", "Topo" }, { "Satellite", "Satellite" }, { "Sharp", "Nette" }, { "Winter", "Hiver" } };
        for (String[] x : w) FR_WORDS.put(x[0], x[1]);
    }
    private String tr(String s) { if (!fr) return s; String f = FR_WORDS.get(s); return f != null ? f : s; }
    // A name without emoji (a grade mark in a map name; the app shows line icons, never emoji). The same rule as
    // TrailMapPlugin.swift: pictographs, the symbol blocks except ★ ☆ ✓ ✔ (a ridden trail's mark, Japanese names), and
    // the joiners and keycaps that go with emoji.
    private static String noEmoji(String s) {
        return s == null ? "" : s.replaceAll("[\\x{1F000}-\\x{1FAFF}\\x{2600}-\\x{2604}\\x{2607}-\\x{2712}\\x{2715}-\\x{27BF}\\x{2B00}-\\x{2BFF}\\x{E0020}-\\x{E007F}\\x{FE0F}\\x{200D}\\x{20E3}]", "").trim();
    }
    private TextView pill(String title, View.OnClickListener tap) {
        title = tr(title);
        TextView b = new TextView(activity);
        b.setText(title);
        b.setTextColor(INK);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        b.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        b.setPadding(dp(14), dp(10), dp(14), dp(10));
        b.setBackground(round(Color.argb(245, 255, 255, 255), 22));
        b.setElevation(dp(3));
        b.setClickable(true);
        b.setOnClickListener(tap);
        return b;
    }
    // The app's own line icons (line-icons.js "map", index.html's Layers button: 24 x 24, 2 px stroke, round ends), drawn
    // in the button's text colour (phone test round 5, B3, 2026-12-18: the style button showed a square sign before
    // its name and Layers a three-bar sign, while the page's own buttons have these drawings). The same lines as TrailMapPlugin.swift linePaths.
    static final java.util.Map<String, float[][]> LINE_PATHS = new java.util.HashMap<>();
    static {
        LINE_PATHS.put("map", new float[][] { { 3, 6.5f, 9, 4, 15, 6.5f, 21, 4, 21, 17.5f, 15, 20, 9, 17.5f, 3, 20, 3, 6.5f }, { 9, 4, 9, 17.5f }, { 15, 6.5f, 15, 20 } });
        LINE_PATHS.put("layers", new float[][] { { 12, 3, 2.5f, 8, 12, 13, 21.5f, 8, 12, 3 }, { 2.5f, 12, 12, 17, 21.5f, 12 }, { 2.5f, 16, 12, 21, 21.5f, 16 } });
    }
    static final class LineIcon extends android.graphics.drawable.Drawable {
        private final float[][] lines;
        private final android.graphics.Paint paint = new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG);
        LineIcon(float[][] lines, int colour) {
            this.lines = lines;
            paint.setStyle(android.graphics.Paint.Style.STROKE);
            paint.setStrokeCap(android.graphics.Paint.Cap.ROUND);
            paint.setStrokeJoin(android.graphics.Paint.Join.ROUND);
            paint.setColor(colour);
        }
        @Override public void draw(android.graphics.Canvas c) {
            android.graphics.Rect b = getBounds();
            float k = b.width() / 24f;
            paint.setStrokeWidth(2 * k);
            android.graphics.Path p = new android.graphics.Path();
            for (float[] l : lines) {
                if (l.length < 4) continue;
                p.moveTo(b.left + l[0] * k, b.top + l[1] * k);
                for (int i = 2; i + 1 < l.length; i += 2) p.lineTo(b.left + l[i] * k, b.top + l[i + 1] * k);
            }
            c.drawPath(p, paint);
        }
        @Override public void setAlpha(int a) { paint.setAlpha(a); }
        @Override public void setColorFilter(android.graphics.ColorFilter f) { paint.setColorFilter(f); }
        @Override public int getOpacity() { return android.graphics.PixelFormat.TRANSLUCENT; }
    }
    private TextView withIcon(TextView b, String name) {
        float[][] lines = LINE_PATHS.get(name);
        if (lines == null) return b;
        LineIcon d = new LineIcon(lines, INK);
        d.setBounds(0, 0, dp(16), dp(16));
        b.setCompoundDrawablesRelative(d, null, null, null);
        b.setCompoundDrawablePadding(dp(6));
        b.setGravity(Gravity.CENTER_VERTICAL);
        return b;
    }
    private LinearLayout.LayoutParams gap() {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        p.setMarginEnd(dp(8));
        return p;
    }
    private LayoutParams at(int gravity, int l, int t, int r, int b) {
        LayoutParams p = new LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT, gravity);
        p.setMargins(dp(l), dp(t), dp(r), dp(b));
        return p;
    }
}
