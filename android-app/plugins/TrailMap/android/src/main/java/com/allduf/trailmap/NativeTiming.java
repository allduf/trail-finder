package com.allduf.trailmap;

import android.os.SystemClock;
import com.getcapacitor.JSObject;
import java.util.HashMap;
import java.util.Map;
import org.maplibre.android.maps.Style;
import org.maplibre.android.tile.TileOperation;

// Where the phone's own map spends its time before it is drawn (alex 2026-12-21, the 2-second rule: alex's iPhone drew
// its map in 3.3 s typical, 1.3 s on Dec 7-8, and the page alone can't see why). From this build on:
//   - open() answers with times: ms from the moment open() reached the app to: style (the map style loaded), ask (the
//     first map picture asked for), askNet (the first asked from the network), tile (the first picture in), frame (the
//     first frame drawn), full (the first frame with everything in: MapLibre's fully rendered, which also waits for the
//     heights and the shading), ready (the open answered as drawn); cache / net / err: pictures in from the phone's
//     cache, from the network, failed, until then.
//   - a sport switch: the page sends the key "timing" with "switch" once it has sent the new sport's style and first
//     trails (or 1.5 s after the tap with no trail change), and the map sends "drawnTimes" { kind: "switch", style (when
//     a new style was still loading), trails (those trails on the map), frame, full, cache, net, err } with the first
//     frame with all of it in, or after 10 s with late: true. The page counts the switch from the tap. "switch:n" numbers
//     it (n comes back), so a late answer is never counted for the next switch. "Those trails" are what the page had
//     sent by then: trails still coming from the network after that are not waited for.
// Only timings: nothing on the map changes. This entry tells the page this build can (TrailMap.features has "timing");
// the screen takes the key itself (TrailMapScreen.setLayer). Same as the iPhone's NativeTiming.swift.
final class NativeTiming implements NativeLayer {
    @Override public String key() { return "timing"; }
    @Override public void added(Style style, TrailMapScreen screen) {}
    @Override public void setData(String data, Style style) {}

    // One open or one switch at a time; each mark is kept the first time only. Tile news can come from MapLibre's own
    // threads, hence synchronized.
    static final class Clock {
        private long t0 = SystemClock.elapsedRealtime();
        private final Map<String, Integer> marks = new HashMap<>();
        private int cache = 0, net = 0, err = 0;
        private String kind = "open";
        private boolean active = true;   // false once nobody reads the times (stop): tile news no longer counted
        synchronized String kind() { return kind; }
        synchronized void start(String k, long at) { kind = k; t0 = at; marks.clear(); cache = net = err = 0; active = true; }
        synchronized void stop() { active = false; }
        synchronized void start(String k) { start(k, SystemClock.elapsedRealtime()); }
        private int ms() { return (int) (SystemClock.elapsedRealtime() - t0); }
        synchronized void mark(String name) { if (!marks.containsKey(name)) marks.put(name, ms()); }
        synchronized boolean has(String name) { return marks.containsKey(name); }
        synchronized void tile(TileOperation op) {
            if (!active) return;
            if (op == TileOperation.RequestedFromCache) mark("ask");
            else if (op == TileOperation.RequestedFromNetwork) { mark("ask"); mark("askNet"); }
            else if (op == TileOperation.LoadFromCache) { mark("tile"); cache++; }
            else if (op == TileOperation.LoadFromNetwork) { mark("tile"); net++; }
            else if (op == TileOperation.Error) err++;
        }
        synchronized JSObject snapshot() {
            JSObject r = new JSObject();
            r.put("kind", kind);
            for (Map.Entry<String, Integer> e : marks.entrySet()) r.put(e.getKey(), e.getValue().intValue());
            r.put("cache", cache);
            r.put("net", net);
            r.put("err", err);
            return r;
        }
    }
}
