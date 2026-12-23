package com.allduf.trailmap;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import okhttp3.Call;
import okhttp3.Callback;
import okhttp3.Dispatcher;
import okhttp3.Headers;
import okhttp3.HttpUrl;
import okhttp3.Interceptor;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Protocol;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.ResponseBody;

// Up close (zoom 12 and more) Esri's photo is a patchwork: a town's own air photo beside satellite photos of other years,
// with hard edges and other colours (alex 2026-12-22, Fishing 3D at Squamish). Its broad colours come from the even,
// zoomed-out photo (zoom 11, lifted as EsriFar does); every detail stays the sharp photo's own. The website does the same
// (even-photo.js, which explains how) and the iPhone in EsriEven.swift. The sums are in EvenColours.
// Called by TileRewriter's interceptor, off the main thread. A photo never waits for its colours: it shows as it
// came, and the map asks for it again a moment later (Raw).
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

    // A photo whose colours aren't known yet shows at once as it came. It's kept here in memory, and the map asks for it
    // again 1, 2, 4, then every 8 s: answered from here, with its colours once they're known, never downloaded twice.
    // After about a minute and a half (a signal too weak for the colours) it stays as it is until it's needed again.
    private static final class Raw {
        final byte[] body; final MediaType type; final Headers headers; int asked = 0;
        Raw(byte[] body, MediaType type, Headers headers) { this.body = body; this.type = type; this.headers = headers; }
    }
    private static final Map<String, Raw> raws = latest(150);   // ~4 MB

    static Response answer(Interceptor.Chain chain, Request r, int[] t) throws IOException {
        String key = t[0] + "/" + t[1] + "/" + t[2];
        CompletableFuture<float[]> grid = grid(r.url(), t[1] >> (t[0] - 12), t[2] >> (t[0] - 12));   // asked with the photo, not after it
        Raw raw;
        synchronized (raws) { raw = raws.get(key); }
        if (raw == null) {
            // Only ever "changed since?" about an evened one (as EsriFar's mark).
            String had = r.header("If-None-Match");
            Request.Builder q = r.newBuilder().url(real(r.url().toString())).removeHeader("If-None-Match").removeHeader("If-Modified-Since");
            if (had != null && had.startsWith(MARK)) q.header("If-None-Match", had.substring(MARK.length()));
            Response res = chain.proceed(q.build());
            String tag = res.header("ETag");
            if (res.code() == 304) return tag == null ? res : res.newBuilder().header("ETag", MARK + tag).build();
            ResponseBody body = res.body();
            if (res.code() != 200 || body == null) return res;
            raw = new Raw(body.bytes(), body.contentType(), res.headers().newBuilder().removeAll("Content-Length").build());
        }
        float[] d = null;
        try { d = grid.getNow(null); } catch (RuntimeException failed) {}   // (couldn't be worked out: tried again with the next ask)
        byte[] out = d == null ? null : evened(raw.body, d, t);
        int asked;
        synchronized (raws) {
            if (d != null) raws.remove(key); else raws.put(key, raw);
            asked = raw.asked++;
        }
        Response.Builder b = new Response.Builder().request(r).protocol(Protocol.HTTP_1_1).code(200).message("OK").headers(raw.headers)
            .body(ResponseBody.create(out != null ? out : raw.body, raw.type));
        String tag = raw.headers.get("ETag");
        if (out != null) { if (tag != null) b.header("ETag", MARK + tag); }
        else b.removeHeader("Expires").header("Cache-Control", d == null && asked < 14 ? "max-age=" + (1 << Math.min(3, asked)) : "no-cache");   // as it came: not kept
        return b.build();
    }
    private static byte[] evened(byte[] in, float[] d, int[] t) {
        try {
            int[] wh = new int[2], px = pixels(in, wh);
            if (px == null) return null;
            EvenColours.apply(px, wh[0], wh[1], d, t[0], t[1], t[2]);
            Bitmap m = Bitmap.createBitmap(px, wh[0], wh[1], Bitmap.Config.ARGB_8888);
            ByteArrayOutputStream o = new ByteArrayOutputStream(in.length * 2);
            boolean ok = m.compress(Bitmap.CompressFormat.JPEG, 85, o);
            m.recycle();
            return ok ? o.toByteArray() : null;
        } catch (RuntimeException | OutOfMemoryError e) { return null; }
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
    // Four squares worked out at a time, the latest asked for first: after a quick move, the ones on screen don't wait for
    // those left behind. More than 24 in line: the oldest is let go (asked again if its photos are needed again).
    private static final class Job {
        final String key; final HttpUrl like; final int x, y;
        final CompletableFuture<float[]> done = new CompletableFuture<>();
        Job(String key, HttpUrl like, int x, int y) { this.key = key; this.like = like; this.x = x; this.y = y; }
    }
    private static final ArrayList<Job> line = new ArrayList<>();
    private static int on = 0;
    private static CompletableFuture<float[]> grid(HttpUrl like, int x, int y) {
        String key = x + "/" + y;
        CompletableFuture<float[]> f;
        Job old = null;
        synchronized (line) {
            f = grids.get(key);
            if (f == null || f.isCompletedExceptionally()) {
                Job j = new Job(key, like, x, y);
                grids.put(key, f = j.done);
                line.add(j);
                if (line.size() > 24) old = line.remove(0);
            } else {
                for (int i = 0; i < line.size(); i++) if (line.get(i).key.equals(key)) { line.add(line.remove(i)); break; }
            }
        }
        if (old != null) old.done.completeExceptionally(new IOException("left behind"));
        next();
        return f;
    }
    private static void next() {
        while (true) {
            Job j;
            synchronized (line) {
                if (on >= 4 || line.isEmpty()) return;
                on++;
                j = line.remove(line.size() - 1);
            }
            make(j.like, j.x, j.y).whenComplete((d, e) -> {
                synchronized (line) { on--; }
                if (d != null) j.done.complete(d); else j.done.completeExceptionally(e);
                next();
            });
        }
    }
    private static CompletableFuture<float[]> make(HttpUrl like, int x, int y) {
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
    }
}
