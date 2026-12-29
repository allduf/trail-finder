package com.allduf.trailmap;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import okhttp3.HttpUrl;
import okhttp3.MediaType;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.ResponseBody;

// Zoomed out (zoom 11 and below) Esri sends a different, much darker photo (15 m) than from zoom 12: forest was almost
// black, so the far hills in native 3D turned black behind the near ones (alex 2026-12-22, Fishing 3D at Squamish). Its
// green land is lifted on the phone, as the picture arrives, to the brightness of the photo from zoom 12. Water, snow and
// ice already match and stay as they are (blue at least as strong as green). The website does the same with the same
// numbers (index.html, tfFarPhoto) and the iPhone in EsriFar.swift: change all three together (scripts/photo-far/check.mjs).
// Called by TileRewriter's interceptor, off the main thread. A picture that can't be read goes on as it came.
final class EsriFar {
    static final int FAR_ZOOM = 11;
    private static final String TILE = "/World_Imagery/MapServer/tile/";

    // Esri's photo, zoomed out: .../World_Imagery/MapServer/tile/{z}/{y}/{x}, through the app's key or without.
    static boolean far(HttpUrl u) { return far(u.host(), u.encodedPath()); }
    static boolean far(String host, String path) {
        if (!"ibasemaps-api.arcgis.com".equals(host) && !"server.arcgisonline.com".equals(host)) return false;
        int i = path.indexOf(TILE);
        if (i < 0) return false;
        int a = i + TILE.length(), b = path.indexOf('/', a);
        if (b < 0) return false;
        try { return Integer.parseInt(path.substring(a, b)) <= FAR_ZOOM; } catch (NumberFormatException e) { return false; }
    }

    // Lifts the pixels in place (0xAARRGGBB).
    static void lift(int[] px) {
        for (int i = 0; i < px.length; i++) {
            int p = px[i], r = p >> 16 & 255, g = p >> 8 & 255, b = p & 255;
            float v = Math.min(1f, (g - b + 14) / 34f);
            if (v <= 0) continue;
            int r2 = r < 130 ? Math.min(255, (int) (r + v * (30 - 0.23f * r) + 0.5f)) : r;
            int g2 = g < 154 ? Math.min(255, (int) (g + v * (37 - 0.24f * g) + 0.5f)) : g;
            int b2 = b < 200 ? Math.min(255, (int) (b + v * (36 - 0.18f * b) + 0.5f)) : b;
            px[i] = p & 0xff000000 | r2 << 16 | g2 << 8 | b2;
        }
    }
    // The lifted picture as a JPEG, or null when it can't be read.
    private static byte[] lifted(byte[] in) {
        try {
            BitmapFactory.Options o = new BitmapFactory.Options();
            o.inMutable = true;
            o.inPreferredConfig = Bitmap.Config.ARGB_8888;
            Bitmap m = BitmapFactory.decodeByteArray(in, 0, in.length, o);
            if (m == null) return null;
            int w = m.getWidth(), h = m.getHeight();
            int[] px = new int[w * h];
            m.getPixels(px, 0, w, 0, 0, w, h);
            lift(px);
            m.setPixels(px, 0, w, 0, 0, w, h);
            ByteArrayOutputStream out = new ByteArrayOutputStream(in.length * 2);
            boolean ok = m.compress(Bitmap.CompressFormat.JPEG, 92, out);
            m.recycle();
            return ok ? out.toByteArray() : null;
        } catch (RuntimeException | OutOfMemoryError e) { return null; }
    }

    // MapLibre keeps the lifted picture and later asks "changed since?" with its ETag. A dark copy kept by an older build
    // would get "not changed" and stay dark for good, so ours carry their own mark: without it the picture is downloaded again.
    private static final String MARK = "far1-";
    static Request ask(Request r) {
        String t = r.header("If-None-Match");
        Request.Builder q = r.newBuilder().url(EsriEven.real(r.url().toString())).removeHeader("If-None-Match").removeHeader("If-Modified-Since");
        if (t != null && t.startsWith(MARK)) q.header("If-None-Match", t.substring(MARK.length()));
        return q.build();
    }
    static Response answer(Response res) throws IOException {
        String tag = res.header("ETag");
        if (res.code() == 304) return tag == null ? res : res.newBuilder().header("ETag", MARK + tag).build();   // (only ever about a lifted one: ask above)
        ResponseBody body = res.body();
        if (res.code() != 200 || body == null) return res;
        MediaType type = body.contentType();
        byte[] in = body.bytes(), out = lifted(in);
        Response.Builder b = res.newBuilder().removeHeader("Content-Length").body(ResponseBody.create(out != null ? out : in, type));
        if (out != null && tag != null) b.header("ETag", MARK + tag);
        return b.build();
    }
}
