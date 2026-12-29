package com.allduf.trailmap;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import okhttp3.HttpUrl;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import org.json.JSONArray;
import org.json.JSONObject;

// Skiing's Winter map in native 3D, the same as the iPhone's (WinterTiles.swift; alex 2026-11-20: "can we have the
// Winter map like that?"): the same pictures as the web 3D map's Winter, straight from their sites. Bottom to top: last
// winter's far-view photos of all of Canada (zooms 3-10), last winter's 10 m photos around ski spots (zooms 6-14) and the
// AI-sharpened ones (zooms 11-15). The photos are spread over many sites by zoom-11 square, worked out from the square
// (as tfWinterShard and sharpBase in map3d.js). MapLibre fills {z}/{x}/{y} into one address only, so the style asks a
// made-up address (HOST) and this object, through TileRewriter, turns it into the real one. Lists of squares (~55 KB)
// are loaded once, before the Winter style is shown. Also the late-summer mountains over Satellite in the Sea to Sky.
// Keep the sites, revisions and sums in step with WinterTiles.swift and map3d.js.
final class WinterTiles {
    static final String HOST = "winter.trailfinder.invalid";
    static final String CREDIT = "Winter: Copernicus Sentinel-2 data 2025-2026 (ESA), via AWS Open Data";
    private static final String[] LISTS = {
        "https://trailfinder-w1-0.pages.dev/trail-finder-winter/blocks.json",
        "https://trailfinder-w2-0.pages.dev/trail-finder-winter2/blocks.json",
        "https://trailfinder-sharp-0.pages.dev/trail-finder-winter2/sharp.json",
        "https://trailfinderapp.ca/data/sharp-canada.json",
        // Sharpened squares on the R2 photo site (photos.trailfinderapp.ca, sharp-r2.yml, 2026-12-10): checked first,
        // so squares can move there from the Pages sites with no new app build.
        "https://trailfinderapp.ca/data/sharp-r2.json"
    };
    static final String SHARP_REV = "?r=4";    // SHARP_REV in map3d.js (and WinterTiles.swift sharpRev)
    static final String JAPAN_SHARP = "sj" + SHARP_REV.replaceAll("\\D", "");   // "sj4": Japan's, asked for again after each rebuild (sources, below)
    static boolean inJapan(double lon) { return lon > 100; }
    private static final String SUMMER_REV = "?r=1";   // SUMMER_REV in map3d.js

    static final WinterTiles shared = new WinterTiles();

    private final Object lock = new Object();
    private final Map<Integer, Integer> have = new HashMap<>();      // zoom-11 square (x * 4096 + y) -> 0 (first site) or 1
    private final Map<String, int[]> some = new HashMap<>();         // zoom 6-10 tile "z/x/y" -> squares under it on each site
    private Set<Integer> sharpWest = new HashSet<>();                // sharpened squares on trailfinder-sharp-0..9
    private Set<Integer> sharpCa = new HashSet<>();                  // sharpened squares on trailfinder-sharpca-0..47
    private Set<Integer> sharpR2 = new HashSet<>();                  // sharpened squares on photos.trailfinderapp.ca (R2)
    private Set<Integer> summer;                                     // late-summer squares (null until known)
    private boolean loaded = false, stale = false, installed = false, summerAsked = false;
    private final List<Consumer<Boolean>> waiting = new ArrayList<>();
    private boolean starting = false;   // the load under way is loadFirst's
    private final ExecutorService pool = Executors.newFixedThreadPool(4);
    private final Handler main = new Handler(Looper.getMainLooper());
    private final OkHttpClient http = new OkHttpClient.Builder().callTimeout(30, TimeUnit.SECONDS).build();
    private File dir;

    boolean ready() { synchronized (lock) { return loaded; } }
    // The lists came from their sites just now (not the copy kept for no signal, which may lack newer squares).
    boolean fresh() { synchronized (lock) { return loaded && !stale; } }

    // The address rewriter: set once a 3D screen opens (the late-summer mountains need it too, no lists).
    void install(Context ctx) {
        synchronized (lock) {
            if (dir == null) { dir = new File(ctx.getFilesDir(), "trail-map"); dir.mkdirs(); }
            if (!installed) { installed = true; TileRewriter.add(HOST, this::rewrite); }
        }
        loadSummer();
        loadBackup();
    }

    // Our own satellite photos as Satellite's backup (alex 2026-11-29: "loading our own image for weak signal but I still
    // want to see the real satellite when we have signal"): drawn UNDER Esri's photo, so with signal Esri's covers them, and
    // where Esri's can't come (weak or no signal) ours show instead of an empty map. Small (~7 KB), so the phone keeps them
    // (MapMemory) and an area saved for no signal can keep them too (OfflinePacks part "back"). What and where comes from
    // the site (BACKUP_URL), so photos built later need no new app build: until that file is there, nothing is drawn or
    // asked for. Its last copy is kept for the next start (and no signal). The same as WinterTiles.swift's.
    //   { "tiles": "https://.../{k}/{z}/{x}/{y}.webp" ({k}: the site number, (x * 31 + y) % shards of the zoom-11 square,
    //     or of the tile itself below zoom 11), "shards": 48, "minzoom": 11, "maxzoom": 15, "credit": "...",
    //     "list": "https://.../squares.json" (optional: [[x, y], ...] zoom-11 squares that have photos) }
    static final class Backup {
        final String tiles, credit; final int shards, minZ, maxZ; final Set<Integer> squares;
        Backup(String tiles, int shards, int minZ, int maxZ, String credit, Set<Integer> squares) {
            this.tiles = tiles; this.shards = shards; this.minZ = minZ; this.maxZ = maxZ; this.credit = credit; this.squares = squares;
        }
    }
    static final String BACKUP_URL = "https://trailfinderapp.ca/data/photo-backup.json";
    private Backup backupCfg;
    private boolean backupAsked = false;
    Backup backup() { synchronized (lock) { return backupCfg; } }

    private static Backup parseBackup(String text, String list) {
        if (text == null) return null;
        try {
            JSONObject o = new JSONObject(text);
            String t = o.optString("tiles", "");
            if (!t.startsWith("https://") || !t.contains("{z}") || !t.contains("{x}") || !t.contains("{y}")) return null;
            int n = o.optInt("shards", 1), lo = o.optInt("minzoom", 11), hi = o.optInt("maxzoom", 15);
            if (n < 1 || lo < 0 || hi > 18 || lo > hi) return null;
            Set<Integer> sq = null;
            List<int[]> l = list == null ? null : pairs(list);
            if (l != null) { sq = new HashSet<>(); for (int[] p : l) sq.add(p[0] * 4096 + p[1]); }
            return new Backup(t, n, lo, hi, o.optString("credit", "Copernicus Sentinel-2 data (ESA)"), sq);
        } catch (Exception e) { return null; }
    }
    private File backupFile(String name) { synchronized (lock) { return dir == null ? null : new File(dir, name); } }
    private static String readFile(File f) {
        if (f == null || !f.exists()) return null;
        try { return new String(java.nio.file.Files.readAllBytes(f.toPath()), java.nio.charset.StandardCharsets.UTF_8); } catch (Exception e) { return null; }
    }
    private static void writeFile(File f, String text) {
        if (f == null) return;
        try {
            if (text == null) { f.delete(); return; }
            java.nio.file.Files.write(f.toPath(), text.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        } catch (Exception ignored) {}
    }

    private void loadBackup() {
        synchronized (lock) { if (backupAsked) return; backupAsked = true; }
        File cf = backupFile("photo-backup.json"), lf = backupFile("photo-backup-list.json");
        // The last copy, read now (a few KB, once per app start) so the first 3D screen already draws the photos.
        Backup kept = parseBackup(readFile(cf), readFile(lf));
        synchronized (lock) { if (backupCfg == null) backupCfg = kept; }
        pool.execute(() -> {
            int code = 0; String text = null;
            try (Response r = http.newCall(new Request.Builder().url(BACKUP_URL).build()).execute()) {
                code = r.code();
                if (code == 200 && r.body() != null) text = r.body().string();
            } catch (Exception ignored) {}
            if (code == 404) {   // taken down on the site: none drawn from the next style on (areas already saved keep theirs)
                synchronized (lock) { backupCfg = null; }
                return;
            }
            if (parseBackup(text, null) == null) { synchronized (lock) { backupAsked = false; } return; }   // again next 3D open
            String list = null;
            try {
                String l = new JSONObject(text).optString("list", "");
                if (l.startsWith("https://")) {
                    list = get(l);
                    if (list == null || pairs(list) == null) { synchronized (lock) { backupAsked = false; } return; }
                }
            } catch (Exception e) { synchronized (lock) { backupAsked = false; } return; }
            writeFile(cf, text); writeFile(lf, list);
            Backup b = parseBackup(text, list);
            synchronized (lock) { backupCfg = b; }
        });
    }

    static JSONArray summerBounds() { return BaseStyles.a(-123.58, 49.6, -122.17, 50.74); }

    // The Winter style's sources and layers (BaseStyles adds the heights, roads and names): bottom to top, Esri's photo
    // far out only, last winter's far-view photos of Canada, the 10 m Winter photos, the sharpened ones.
    static JSONObject sources(String esri, String credit) {
        JSONArray canada = BaseStyles.a(-141.1, 41.6, -52, 70);
        // "minzoom" 0 for the sharpened photos, though the first ones are at zoom 11: in tilted 3D MapLibre takes bigger squares
        // far away, but never bigger than a source's minzoom, so all the ground to the horizon was asked for in zoom 11 squares.
        // Tipped to 80° at Blackcomb a real iPhone held 9,306 pictures and drew 18 frames a second (2026-12-22, run 51164789930;
        // alex the same day: "Did not crash but it is really slow"). The big squares are answered on the phone as see-through;
        // the layer's own minzoom keeps it off where the flat map never had it.
        // "far": the same Esri photos far out (zoom 9 at most: a few pictures for a whole view) under everything, so ground whose
        // own squares aren't in yet shows blurred, never white (alex's Niseko recordings, 2026-12-23: "Map load slowly", big white
        // holes 8-10 s after a jump). Japan only here: in Canada "wide" already does this.
        // "sharpjp": Japan's sharpened photos, at a made-up address with their revision in it. MapLibre files a photo without its
        // ?r=, so photos seen before a rebuild stayed up to 30 days (alex 2026-12-22, Niseko: a summer patch in the winter photos).
        // "widejp": last winter's far-view photos of Japan, as "wide" is Canada's (a source has one box): after a search from
        // Whistler Niseko was green summer photos for 3 s, and one square stayed green (alex's recording, 2026-12-28).
        return BaseStyles.o(
            "far", BaseStyles.o("type", "raster", "tileSize", 256, "maxzoom", 9, "bounds", BaseStyles.a(122.8, 24, 146.5, 45.8), "tiles", BaseStyles.a(esri)),
            "esri", BaseStyles.o("type", "raster", "tileSize", 256, "maxzoom", 12, "attribution", credit, "tiles", BaseStyles.a(esri)),
            "wide", BaseStyles.o("type", "raster", "tileSize", 256, "minzoom", 3, "maxzoom", 10, "bounds", canada, "tiles", at("wide"), "attribution", CREDIT),
            "widejp", BaseStyles.o("type", "raster", "tileSize", 256, "minzoom", 3, "maxzoom", 10, "bounds", BaseStyles.a(122.8, 24, 146.5, 45.8), "tiles", at("wide"), "attribution", CREDIT),
            "winter", BaseStyles.o("type", "raster", "tileSize", 256, "minzoom", 6, "maxzoom", 14, "bounds", BaseStyles.a(-141, 24, 146.5, 70), "tiles", at("w")),
            "sharp", BaseStyles.o("type", "raster", "tileSize", 256, "minzoom", 0, "maxzoom", 15, "bounds", canada, "tiles", at("s")),
            "sharpjp", BaseStyles.o("type", "raster", "tileSize", 256, "minzoom", 0, "maxzoom", 15, "bounds", BaseStyles.a(122.8, 24, 146.5, 45.8), "tiles", at(JAPAN_SHARP))   // Canada and Japan's ski mountains (R2, 2026-12-12), the same box as "winter": a tile in no list gets the tiny "not found" (NONE)
        );
    }
    static JSONArray layers() {
        JSONArray out = BaseStyles.a(BaseStyles.o("id", "background", "type", "background", "paint", BaseStyles.o("background-color", "#e8ebee")),
            BaseStyles.o("id", "far", "type", "raster", "source", "far", "minzoom", 8.5, "paint", BaseStyles.o("raster-fade-duration", 0)));
        for (String id : new String[] { "esri", "wide", "widejp", "winter" }) out.put(BaseStyles.o("id", id, "type", "raster", "source", id));
        for (String id : new String[] { "sharp", "sharpjp" }) out.put(BaseStyles.o("id", id, "type", "raster", "source", id, "minzoom", 9.5));
        return out;
    }
    private static JSONArray at(String kind) { return BaseStyles.a("https://" + HOST + "/" + kind + "/{z}/{x}/{y}"); }

    private String get(String url) { return get(url, http); }
    private String get(String url, OkHttpClient by) {
        try (Response r = by.newCall(new Request.Builder().url(url).build()).execute()) {
            if (r.code() != 200 || r.body() == null) return null;
            return r.body().string();
        } catch (Exception e) { return null; }
    }
    private static List<int[]> pairs(String text) {
        List<int[]> out = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(text);
            for (int i = 0; i < a.length(); i++) {
                JSONArray p = a.optJSONArray(i);
                if (p != null && p.length() == 2) out.add(new int[] { p.getInt(0), p.getInt(1) });
            }
        } catch (Exception e) { return null; }
        return out;
    }

    // summer.json, the late-summer squares (zoom 11), so tiles elsewhere in the box aren't asked for.
    private void loadSummer() {
        synchronized (lock) { if (summerAsked) return; summerAsked = true; }
        pool.execute(() -> {
            String t = get("https://trailfinder-summer.pages.dev/trail-finder-summer/summer.json");
            List<int[]> list = t == null ? null : pairs(t);
            synchronized (lock) {
                if (list == null) { summerAsked = false; return; }   // asked again next time a 3D screen opens
                Set<Integer> s = new HashSet<>();
                for (int[] p : list) s.add(p[0] * 4096 + p[1]);
                summer = s;
            }
        });
    }

    // done(true) once the lists are in (on the main thread); done(false) when they couldn't come (offline, no copy).
    void load(Context ctx, Consumer<Boolean> done) {
        install(ctx);
        load(ctx, false, done);
    }
    // atStart: loadFirst's own load. It gives up after 6 s and counts only with all five lists in; whoever joined it
    // meanwhile (a map opening) then gets a load of its own, on the connection of that moment. As WinterTiles.swift load.
    private void load(Context ctx, boolean atStart, Consumer<Boolean> done) {
        synchronized (lock) {
            if (loaded && !stale) { main.post(() -> done.accept(true)); return; }
            boolean first = waiting.isEmpty();
            if (first) starting = atStart;
            waiting.add(!first && starting ? (ok) -> { if (ok) done.accept(true); else load(ctx, done); } : done);
            if (!first) return;
        }
        OkHttpClient by = atStart ? http.newBuilder().callTimeout(6, TimeUnit.SECONDS).build() : http;
        pool.execute(() -> {
            List<List<int[]>> got = new ArrayList<>();
            boolean[] kept = { false };
            CountDownLatch all = new CountDownLatch(LISTS.length);
            for (int i = 0; i < LISTS.length; i++) got.add(null);
            for (int i = 0; i < LISTS.length; i++) {
                final int n = i;
                new Thread(() -> {
                    String t = get(LISTS[n], by);
                    List<int[]> list = t == null ? null : pairs(t);
                    File f = kept(n);
                    if (list != null && f != null) {   // whole or not at all (useKept may read it at the same time)
                        File tmp = new File(f.getPath() + ".tmp");
                        try (FileOutputStream out = new FileOutputStream(tmp)) { out.write(t.getBytes(StandardCharsets.UTF_8)); } catch (IOException ignored) {}
                        if (!tmp.renameTo(f)) tmp.delete();
                    }
                    // No signal: the copy from the last time, so Winter still opens.
                    if (list == null && f != null && f.exists()) {
                        try { list = pairs(new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8)); } catch (IOException ignored) {}
                        if (list != null) synchronized (kept) { kept[0] = true; }
                    }
                    synchronized (got) { got.set(n, list); }
                    all.countDown();
                }).start();
            }
            try { all.await(60, TimeUnit.SECONDS); } catch (InterruptedException ignored) {}
            List<Consumer<Boolean>> calls;
            boolean ok;
            synchronized (got) { ok = atStart ? !got.contains(null) : got.get(0) != null || got.get(1) != null; }
            synchronized (lock) {
                if (ok) {
                    boolean old, wasKept = loaded && stale;
                    synchronized (kept) { old = kept[0]; }
                    boolean diff;
                    synchronized (got) { diff = apply(got, old); }
                    if (diff && wasKept) { List<Runnable> rs = new ArrayList<>(changed); main.post(() -> { for (Runnable r : rs) r.run(); }); }
                }
                calls = new ArrayList<>(waiting);
                waiting.clear();
                starting = false;
            }
            final boolean res = ok;
            main.post(() -> { for (Consumer<Boolean> f : calls) f.accept(res); });
        });
    }

    // The lists into the squares the rewriter reads (called with the lock held). A second load (the first came from the
    // kept copy) starts over. As WinterTiles.swift apply.
    private boolean apply(List<List<int[]>> got, boolean old) {
        Map<Integer, Integer> wasHave = new HashMap<>(have);
        Set<Integer> wasWest = sharpWest, wasCa = sharpCa, wasR2 = sharpR2;
        have.clear();
        some.clear();
        for (int site = 0; site < 2; site++) {
            List<int[]> list = got.get(site);
            if (list == null) continue;
            for (int[] p : list) {
                int k = p[0] * 4096 + p[1];
                if (have.containsKey(k)) continue;
                have.put(k, site);
                for (int z = 6; z < 11; z++) {
                    String t = z + "/" + (p[0] >> (11 - z)) + "/" + (p[1] >> (11 - z));
                    int[] c = some.get(t);
                    if (c == null) { c = new int[2]; some.put(t, c); }
                    c[site]++;
                }
            }
        }
        Set<Integer> west = new HashSet<>(), ca = new HashSet<>(), r2 = new HashSet<>();
        List<int[]> w = got.get(2), c = got.get(3), r = got.get(4);
        if (r != null) for (int[] p : r) r2.add(p[0] * 4096 + p[1]);
        if (w != null) for (int[] p : w) west.add(p[0] * 4096 + p[1]);
        if (c != null) for (int[] p : c) { int k = p[0] * 4096 + p[1]; if (!west.contains(k)) ca.add(k); }
        sharpWest = west;
        sharpCa = ca;
        sharpR2 = r2;
        loaded = true;
        stale = old;
        return !wasHave.equals(have) || !wasWest.equals(sharpWest) || !wasCa.equals(sharpCa) || !wasR2.equals(sharpR2);
    }
    // Fresh lists that differ from the kept ones drawn at start: open Winter maps load their style again, so squares added
    // or moved since come from their right site (TrailMapScreen listens, on the main thread).
    private final List<Runnable> changed = new ArrayList<>();
    void onChanged(Runnable r) { synchronized (lock) { changed.add(r); } }
    void offChanged(Runnable r) { synchronized (lock) { changed.remove(r); } }

    // For the map: Winter shows at once from the lists kept from the last time (read from the phone in a few ms) while the
    // fresh ones come and replace them. Skiing's native map waited for all five lists from four sites on every app start
    // before it could ask for one photo: 2-3 s on a tester's iPhone (Sentry "Slow native: 3.0 s", 25 times 2026-12-11..14;
    // a reopen with the lists in memory took 0.7 s). First start (nothing kept): waits as before. Saving a map for no
    // signal still waits for fresh lists (load, fresh). As WinterTiles.swift loadQuick.
    void loadQuick(Context ctx, Consumer<Boolean> done) {
        if (useKept(ctx)) {
            main.post(() -> done.accept(true));
            if (!fresh()) load(ctx, (ok) -> {});   // fresh lists in the background (no signal: asked again next time)
            return;
        }
        load(ctx, done);
    }
    // As the app starts, on a phone with no kept copy (new, or never in Skiing): the lists are on their way before the page
    // asks for the map, not after. The map's own loadQuick then joins this load. Offline, or failed: asked again when the
    // map opens. As WinterTiles.swift loadFirst.
    void loadFirst(Context ctx) {
        synchronized (lock) {
            if (dir == null) { dir = new File(ctx.getFilesDir(), "trail-map"); dir.mkdirs(); }
        }
        for (int i = 0; i < 2; i++) { File f = kept(i); if (f != null && f.exists()) return; }
        load(ctx, true, (ok) -> {});
    }
    // true once lists are in memory, from the kept copy if none were yet.
    // A first load still under way (nothing kept before it): false, so the caller waits for it (its files are being
    // written). Files are read outside the lock (the tile rewriter takes it for every download).
    boolean useKept(Context ctx) {
        install(ctx);
        synchronized (lock) { if (loaded) return true; if (!waiting.isEmpty()) return false; }
        List<List<int[]>> got = new ArrayList<>();
        for (int i = 0; i < LISTS.length; i++) {
            File f = kept(i);
            List<int[]> list = null;
            if (f != null && f.exists()) {
                try { list = pairs(new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8)); } catch (IOException ignored) {}
            }
            got.add(list);
        }
        if (got.get(0) == null && got.get(1) == null) return false;
        synchronized (lock) {
            if (loaded) return true;
            if (!waiting.isEmpty()) return false;
            apply(got, true);
            return true;
        }
    }

    private File kept(int i) {
        synchronized (lock) { return dir == null ? null : new File(dir, "winter-list-" + i + ".json"); }
    }

    // The rewriter (TileRewriter, off the main thread, for every download) for our made-up address; null = no photo.
    private String rewrite(HttpUrl url) {
        List<String> p = url.pathSegments();
        if (p.size() != 4) return null;
        int z, x, y;
        try { z = Integer.parseInt(p.get(1)); x = Integer.parseInt(p.get(2)); y = Integer.parseInt(p.get(3)); } catch (NumberFormatException e) { return null; }
        return real(p.get(0), z, x, y);
    }

    // Is there a photo in this square, for a source of the map's? (Where there is none the phone answers a see-through one.)
    boolean has(String source, int z, int x, int y) {
        String kind = "winter".equals(source) ? "w" : source.startsWith("wide") ? "wide" : "back".equals(source) ? "back" : null;
        return kind == null || real(kind, z, x, y) != null;
    }
    private String real(String kind, int z, int x, int y) {
        int bx = z >= 11 ? x >> (z - 11) : 0, by = z >= 11 ? y >> (z - 11) : 0, sq = bx * 4096 + by;
        switch (kind.startsWith("sj") ? "s" : kind) {
            case "wide": {   // wideSite in map3d.js (Japan's on the R2 photo site)
                if (inJapan((x + 0.5) / (1 << z) * 360 - 180)) return "https://photos.trailfinderapp.ca/trail-finder-wide/" + z + "/" + x + "/" + y + ".webp";
                int k = z < 7 ? 0 : ((x >> (z - 7)) * 31 + (y >> (z - 7))) % 3;
                return "https://trailfinder-wide-" + k + ".pages.dev/trail-finder-wide/" + z + "/" + x + "/" + y + ".webp";
            }
            case "w": {      // winterSite + tfWinterShard in map3d.js
                boolean two;
                synchronized (lock) {
                    if (z >= 11) {
                        Integer s = have.get(sq);
                        if (s == null) return null;
                        two = s == 1;
                    } else {
                        int[] n = some.get(z + "/" + x + "/" + y);
                        if (n == null) return null;
                        two = n[1] > n[0];
                    }
                }
                int k = z < 11 ? 0 : (bx * 31 + by) % (two ? 4 : 14);
                String site = two ? "trailfinder-w2-" + k + ".pages.dev/trail-finder-winter2" : "trailfinder-w1-" + k + ".pages.dev/trail-finder-winter";
                return "https://" + site + "/" + z + "/" + x + "/" + y + ".webp";
            }
            case "s": {      // sharpBase in map3d.js
                if (z < 11 || z > 15) return null;
                String site;
                synchronized (lock) {
                    if (sharpR2.contains(sq)) return "https://photos.trailfinderapp.ca/trail-finder-winter2/" + z + "/" + x + "/" + y + ".webp" + SHARP_REV;
                    if (sharpCa.contains(sq)) site = "trailfinder-sharpca-" + ((bx * 31 + by) % 48);
                    else if (sharpWest.contains(sq)) site = "trailfinder-sharp-" + ((bx * 31 + by) % 10);
                    else return null;
                }
                return "https://" + site + ".pages.dev/trail-finder-winter2/" + z + "/" + x + "/" + y + ".webp" + SHARP_REV;
            }
            case "back": {
                Backup b;
                synchronized (lock) { b = backupCfg; }
                if (b == null || z < b.minZ || z > b.maxZ) return null;
                if (z >= 11 && b.squares != null && !b.squares.contains(sq)) return null;
                int k = (z >= 11 ? bx * 31 + by : x * 31 + y) % b.shards;
                return b.tiles.replace("{k}", String.valueOf(k)).replace("{z}", String.valueOf(z)).replace("{x}", String.valueOf(x)).replace("{y}", String.valueOf(y));
            }
            case "sum": {
                if (z < 11 || z > 15) return null;
                synchronized (lock) { if (summer != null && !summer.contains(sq)) return null; }
                String site = z == 15 ? "trailfinder-summer-15" : "trailfinder-summer";
                return "https://" + site + ".pages.dev/trail-finder-summer/" + z + "/" + x + "/" + y + ".webp" + SUMMER_REV;
            }
            default: return null;
        }
    }
}
