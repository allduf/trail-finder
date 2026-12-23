package com.allduf.trailmap;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import okhttp3.Call;
import okhttp3.Callback;
import okhttp3.Dispatcher;
import okhttp3.HttpUrl;
import okhttp3.Interceptor;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.ResponseBody;

// Up close (zoom 12 and more) Esri's photo is a patchwork: a town's own air photo beside satellite photos of other years,
// with hard edges and other colours (alex 2026-12-22, Fishing 3D at Squamish). Its broad colours come from the even,
// zoomed-out photo (zoom 11, lifted as EsriFar does); every detail stays the sharp photo's own. The website does the same
// (even-photo.js, which explains how) and the iPhone in EsriEven.swift. The sums are in EvenColours.
// Called by TileRewriter's interceptor, off the main thread. A photo whose colours aren't known 0.3 s after it came
// goes on as it came, and the map asks for it once more 2 s later (again).
final class EsriEven {
    private static final String TILE = "/World_Imagery/MapServer/tile/", MARK = "even1-";

    // {z, x, y} of an Esri photo from zoom 12, or null: .../World_Imagery/MapServer/tile/{z}/{y}/{x}.
    static int[] tile(HttpUrl u) { return tile(u.host(), u.encodedPath()); }
    static int[] tile(String host, String path) {
        if (!"ibasemaps-api.arcgis.com".equals(host) && !"server.arcgisonline.com".equals(host)) return null;
        int i = path.indexOf(TILE);
        if (i < 0) return null;
        String[] p = path.substring(i + TILE.length()).split("/");
        if (p.length != 3) return null;
        try {
            int z = Integer.parseInt(p[0]);
            return z >= 12 && z <= 23 ? new int[] { z, Integer.parseInt(p[2]), Integer.parseInt(p[1]) } : null;
        } catch (NumberFormatException e) { return null; }
    }

    // The evened photos have an address of their own on the phone ("even=1", taken off before Esri is asked): MapLibre keeps
    // a photo a day without asking again, so one kept by an older build would show its old colours beside the new ones.
    static String own(String u) { return u + (u.contains("?") ? "&" : "?") + "even=1"; }
    static String real(String u) { return u.replace("&even=1", "").replace("?even=1", ""); }

    // A photo shown as it came, because its colours weren't known yet, is asked for once more 2 s later: true the first
    // time only, so a signal too weak for the colours doesn't download the same photo over and over.
    private static final Set<String> asked = new HashSet<>();
    private static boolean again(int[] t, boolean known) {
        String key = t[0] + "/" + t[1] + "/" + t[2];
        synchronized (asked) {
            if (known) { asked.remove(key); return false; }
            if (asked.size() > 3000) asked.clear();
            return asked.add(key);
        }
    }

    static Response answer(Interceptor.Chain chain, Request r, int[] t) throws IOException {
        // Only ever "changed since?" about an evened one (as EsriFar's mark).
        String had = r.header("If-None-Match");
        Request.Builder q = r.newBuilder().url(real(r.url().toString())).removeHeader("If-None-Match").removeHeader("If-Modified-Since");
        if (had != null && had.startsWith(MARK)) q.header("If-None-Match", had.substring(MARK.length()));
        CompletableFuture<float[]> grid = grid(r.url(), t[1] >> (t[0] - 12), t[2] >> (t[0] - 12));   // asked with the photo, not after it
        Response res = chain.proceed(q.build());
        String tag = res.header("ETag");
        if (res.code() == 304) return tag == null ? res : res.newBuilder().header("ETag", MARK + tag).build();
        ResponseBody body = res.body();
        if (res.code() != 200 || body == null) return res;
        MediaType type = body.contentType();
        byte[] in = body.bytes(), out = null;
        try {
            float[] d = known(grid, chain);
            int[] wh = new int[2], px = d == null ? null : pixels(in, wh);
            if (px != null) {
                EvenColours.apply(px, wh[0], wh[1], d, t[0], t[1], t[2]);
                Bitmap m = Bitmap.createBitmap(px, wh[0], wh[1], Bitmap.Config.ARGB_8888);
                ByteArrayOutputStream o = new ByteArrayOutputStream(in.length * 2);
                if (m.compress(Bitmap.CompressFormat.JPEG, 92, o)) out = o.toByteArray();
                m.recycle();
            }
        } catch (InterruptedException e) { Thread.currentThread().interrupt(); throw new IOException("stopped"); }
        catch (Exception | OutOfMemoryError ignored) {}
        Response.Builder b = res.newBuilder().removeHeader("Content-Length").body(ResponseBody.create(out != null ? out : in, type));
        boolean again = again(t, out != null);
        if (out != null) { if (tag != null) b.header("ETag", MARK + tag); }
        else b.removeHeader("Expires").header("Cache-Control", again ? "max-age=2" : "no-cache");   // as it came: not kept
        return b.build();
    }

    // The grid, waited for 0.3 s at most after the photo came, and not at all once the map has let go of the photo: a
    // waiting photo holds one of the map's 20 downloads.
    private static float[] known(CompletableFuture<float[]> grid, Interceptor.Chain chain) throws Exception {
        for (int i = 0; ; i++) {
            try { return grid.get(100, TimeUnit.MILLISECONDS); }
            catch (TimeoutException e) { if (i >= 2 || chain.call().isCanceled()) return null; }
        }
    }

    private static int[] pixels(byte[] in, int[] wh) {
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inPreferredConfig = Bitmap.Config.ARGB_8888;
        Bitmap m = BitmapFactory.decodeByteArray(in, 0, in.length, o);
        if (m == null) return null;
        int w = wh[0] = m.getWidth(), h = wh[1] = m.getHeight();
        int[] px = new int[w * h];
        m.getPixels(px, 0, w, 0, 0, w, h);
        m.recycle();
        return px;
    }

    // ---------- the grids ----------
    // The latest used stay: ~6 MB of grids, ~7 MB of average colours.
    private static <V> Map<String, V> latest(int max) {
        return new LinkedHashMap<String, V>(32, 0.75f, true) { @Override protected boolean removeEldestEntry(Map.Entry<String, V> e) { return size() > max; } };
    }
    private static final Map<String, CompletableFuture<float[]>> grids = latest(120), near = latest(90), far = latest(14);
    private static OkHttpClient client;
    // Its own downloads: never in line behind the map's own, which wait for them.
    private static synchronized OkHttpClient client() {
        if (client == null) {
            Dispatcher d = new Dispatcher();
            d.setMaxRequestsPerHost(12);
            client = new OkHttpClient.Builder().dispatcher(d).callTimeout(10, TimeUnit.SECONDS).build();
        }
        return client;
    }
    // One that failed isn't kept: asked again the next time.
    private static CompletableFuture<float[]> once(Map<String, CompletableFuture<float[]>> kept, String key, Callable<CompletableFuture<float[]>> make) {
        synchronized (kept) {
            CompletableFuture<float[]> f = kept.get(key);
            if (f != null && !f.isCompletedExceptionally()) return f;
            try { f = make.call(); } catch (Exception e) { f = new CompletableFuture<>(); f.completeExceptionally(e); }
            kept.put(key, f);
            return f;
        }
    }
    private static CompletableFuture<float[]> cells(HttpUrl like, int z, int x, int y) {
        String s = real(like.toString());
        int i = s.indexOf(TILE) + TILE.length(), q = s.indexOf('?', i);
        String url = s.substring(0, i) + z + "/" + y + "/" + x + (q < 0 ? "" : s.substring(q));
        boolean out = z == 11;
        return once(out ? far : near, z + "/" + x + "/" + y, () -> {
            CompletableFuture<float[]> f = new CompletableFuture<>();
            client().newCall(new Request.Builder().url(url).build()).enqueue(new Callback() {
                @Override public void onFailure(Call c, IOException e) { f.completeExceptionally(e); }
                @Override public void onResponse(Call c, Response r) {
                    try (Response res = r) {
                        int[] wh = new int[2], px = res.code() == 200 && res.body() != null ? pixels(res.body().bytes(), wh) : null;
                        if (px == null || wh[0] != 256 || wh[1] != 256) throw new IOException("no photo");
                        if (out) EsriFar.lift(px);
                        f.complete(EvenColours.cells(px, out ? 2 : 4));
                    } catch (Throwable e) { f.completeExceptionally(e); }
                }
            });
            return f;
        });
    }
    private static CompletableFuture<float[]> grid(HttpUrl like, int x, int y) {
        return once(grids, x + "/" + y, () -> {
            final int n = 4096, C = EvenColours.C;
            CompletableFuture<?>[] all = new CompletableFuture<?>[18];
            for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) {
                int X = (x + i - 1 + n) % n, Y = Math.min(n - 1, Math.max(0, y + j - 1));
                all[j * 3 + i] = cells(like, 12, X, Y);
                all[9 + j * 3 + i] = cells(like, 11, X >> 1, Y >> 1);
            }
            return CompletableFuture.allOf(all).thenApply((v) -> {
                float[] a = new float[EvenColours.N * EvenColours.N * 3], b = new float[a.length];
                for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) {
                    int X = (x + i - 1 + n) % n, Y = Math.min(n - 1, Math.max(0, y + j - 1));
                    EvenColours.put(a, i, j, (float[]) all[j * 3 + i].join(), C, 0, 0);
                    EvenColours.put(b, i, j, (float[]) all[9 + j * 3 + i].join(), 2 * C, (X & 1) * C, (Y & 1) * C);
                }
                return EvenColours.work(a, b);
            });
        });
    }
}
