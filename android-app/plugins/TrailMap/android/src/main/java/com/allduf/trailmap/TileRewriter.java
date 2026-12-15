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
                return chain.proceed(r);
            })
            .build());
    }
}
