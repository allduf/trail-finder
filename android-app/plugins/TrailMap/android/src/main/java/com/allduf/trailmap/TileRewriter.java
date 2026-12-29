package com.allduf.trailmap;

import java.io.IOException;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import okhttp3.Dispatcher;
import okhttp3.HttpUrl;
import okhttp3.Interceptor;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Protocol;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.ResponseBody;
import org.maplibre.android.module.http.HttpRequestUtil;

// MapLibre downloads every tile with one OkHttp client for the whole app (as TileRewriter.swift is MapLibre's one URL
// rewriter on the iPhone). Features whose tiles are spread over several sites (Winter photos, the late-summer mountains)
// give their style a made-up address and register its host here with the function that turns it into the real one.
// Called off the main thread, for every download; other addresses pass unchanged.
final class TileRewriter {
    interface Rewrite { String real(HttpUrl url); }
    // A made-up host answered here, without going out (the ground pictures the page paints, NativeGround).
    interface Server { Response serve(Interceptor.Chain chain) throws IOException; }

    private static final Map<String, Rewrite> hosts = new ConcurrentHashMap<>();
    private static final Map<String, Server> servers = new ConcurrentHashMap<>();
    private static boolean installed = false;

    // "No picture here" for a photo or painted tile: a 1x1 see-through PNG, answered on the phone, never a "not found".
    // MapLibre never counts a raster tile that came back "not found" as drawn, so on every frame it looked through all
    // of that layer's tiles for something to show in its place, once per missing square: with the Winter photos' many
    // empty squares in tilted 3D, one frame took seconds (alex's iPhone closed by iOS, build 348, 2026-12-14 9:31 AM PT;
    // the same MapLibre code runs here). A see-through tile counts as drawn, so that search never runs for it.
    static final byte[] EMPTY = android.util.Base64.decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=", android.util.Base64.DEFAULT);
    private static final MediaType PNG = MediaType.get("image/png");

    // The see-through tile, or a picture, as MapLibre's answer: never kept unless keep (a day).
    static Response png(Interceptor.Chain chain, byte[] png, boolean keep) {
        return new Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1).code(200).message("OK")
            .header("Content-Type", "image/png").header("Cache-Control", png != null && keep ? "max-age=86400" : "no-cache")
            .body(ResponseBody.create(png != null ? png : EMPTY, PNG)).build();
    }

    // Trail Finder's own map photos (Winter, sharpened, far-view, late-summer: the trailfinder-*.pages.dev sites) kept on
    // the phone for a week. Cloudflare Pages answers every file "max-age=0, must-revalidate", so on each app start MapLibre
    // asked the network again for every photo it already had before it called the map drawn: alex's iPhone drew Skiing's
    // map in 2.4-3.1 s on a cold start and 0.9 s on a reopen (usage, 2026-12-05..15; the 2-second rule). The photos never
    // change at the same address (sharpened ones carry ?r=), so MapLibre keeps them 7 days, a "not changed" (304) too.
    // Lists (.json), the dirt roads and "not found" answers pass as they come. As PhotoKeep.swift on the iPhone.
    // Last winter's Winter and far-view photos (w1, w2, wide) a week; the sharpened and late-summer ones, rebuilt with a
    // new ?r= that MapLibre's kept copy (under the made-up address) doesn't carry, a day (PhotoKeep.swift on iPhone).
    static final String WEEK = "public, max-age=604800", DAY = "public, max-age=86400";
    static String keepFor(String h) {
        return h.startsWith("trailfinder-w1-") || h.startsWith("trailfinder-w2-") || h.startsWith("trailfinder-wide-") ? WEEK : DAY;
    }
    static boolean mine(HttpUrl u) {
        String h = u.host();
        return h.startsWith("trailfinder-") && h.endsWith(".pages.dev") && !h.startsWith("trailfinder-dirt") && u.encodedPath().endsWith(".webp");
    }
    // Every map photo of ours, the sharpened ones on photos.trailfinderapp.ca too: one that isn't there ("not found") is
    // answered as the see-through tile, never a "not found" (EMPTY above: MapLibre searched all tiles for a stand-in on
    // every frame; alex's iPhone froze and was closed again on build 369, 2026-12-16 9:25 PM PT, Skiing native 3D, the
    // same MapLibre code as here). The lists answer most empty squares on the phone (WinterTiles), but the far-view photos
    // have no list and a listed square can still miss a photo at a closer zoom. As PhotoKeep.swift on the iPhone.
    static boolean photo(HttpUrl u) {
        return u.encodedPath().endsWith(".webp") && (mine(u) || "photos.trailfinderapp.ca".equals(u.host()));
    }
    static Response keep(Request r, Response res) {
        // Not there ("not found", "gone"): kept 5 minutes (a photo still being published shows soon). Any other refusal, a
        // server error or no signal stays an error: MapLibre asks again, never saves a blank square into a map kept for no
        // signal, and the blank-map guard still sees it. As PhotoKeep.swift.
        int c = res.code();
        if (photo(r.url()) && (c == 404 || c == 410)) {
            res.close();
            return new Response.Builder().request(r).protocol(Protocol.HTTP_1_1).code(200).message("OK")
                .header("Content-Type", "image/png").header("Cache-Control", "max-age=300").body(ResponseBody.create(EMPTY, PNG)).build();
        }
        if (!photo(r.url()) || (res.code() != 200 && res.code() != 304)) return res;
        return res.newBuilder().removeHeader("Expires").removeHeader("Cache-Control").header("Cache-Control", keepFor(r.url().host())).build();
    }

    static synchronized void add(String host, Rewrite rewrite) {
        hosts.put(host, rewrite);
        install();
    }
    static synchronized void serve(String host, Server server) {
        servers.put(host, server);
        install();
    }

    private static void install() {
        if (installed) return;
        installed = true;
        Dispatcher d = new Dispatcher();
        d.setMaxRequestsPerHost(20);   // as MapLibre's own client
        HttpRequestUtil.setOkHttpClient(new OkHttpClient.Builder()
            .dispatcher(d)
            .addInterceptor((chain) -> {
                Request r = chain.request();
                Server sv = servers.get(r.url().host());
                if (sv != null) return sv.serve(chain);
                Rewrite f = hosts.get(r.url().host());
                if (f != null) {
                    String real = null;
                    try { real = f.real(r.url()); } catch (Exception ignored) {}
                    HttpUrl u = real == null ? null : HttpUrl.parse(real);
                    // No photo there: the see-through tile, answered here (chain.proceed would send the made-up
                    // address out to the network, where it can't be found: an error MapLibre retries forever).
                    if (u == null && WinterTiles.HOST.equals(r.url().host())) return png(chain, null, false);
                    if (u == null) return new Response.Builder().request(r).protocol(Protocol.HTTP_1_1).code(200).message("OK")   // nothing there (an empty vector tile)
                        .header("Cache-Control", "no-cache").body(ResponseBody.create(new byte[0], null)).build();
                    r = r.newBuilder().url(u).build();
                }
                if (EsriFar.far(r.url())) return EsriFar.answer(chain.proceed(EsriFar.ask(r)));   // Esri's dark zoomed-out photo, lifted
                int[] photo = EsriEven.tile(r.url());
                if (photo != null) return EsriEven.answer(chain, r, photo);   // Esri's patchwork of photo years, evened out
                return keep(r, chain.proceed(r));
            })
            .build());
    }
}
