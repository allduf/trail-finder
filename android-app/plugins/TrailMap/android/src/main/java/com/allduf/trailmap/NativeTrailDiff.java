package com.allduf.trailmap;

import com.getcapacitor.PluginCall;
import java.util.Map;
import java.util.TreeMap;
import org.maplibre.android.maps.Style;

// Only the trails that changed (alex 2026-12-11, "Speed up trails in native 3D"): the page (native-map.js) sent the
// whole 0.7-1.5 MB of trails around the view each time one came or went. From this build on it sends what changed:
// addLines / addDots ("k<tab>feature" a line: k is the page's number for that trail, one already here is replaced),
// gone ("k,k,..." taken off), reset (start from nothing) and dashes as before; the screen keeps the rest. This entry
// only tells the page this build can (TrailMap.features has "trailDiff"). Same as the iPhone's NativeTrailDiff.swift.
final class NativeTrailDiff implements NativeLayer {
    @Override public String key() { return "trailDiff"; }
    @Override public void added(Style style, TrailMapScreen screen) {}
    @Override public void setData(String data, Style style) {}

    // What the page sent with open() or update(): the whole text (diff false: older pages) or the changes.
    static final class Sent {
        final boolean diff, reset;
        final String lines, dots, addLines, addDots, gone, dashes;
        Sent(PluginCall c) {
            diff = Boolean.TRUE.equals(c.getBoolean("diff", false));
            reset = Boolean.TRUE.equals(c.getBoolean("reset", false));
            lines = c.getString("lines", ""); dots = c.getString("dots", "");
            addLines = c.getString("addLines", ""); addDots = c.getString("addDots", "");
            gone = c.getString("gone", ""); dashes = c.getString("dashes", "");
        }
    }

    // The trails the screen has, by the page's number, in its order (lowest first: the flat map's own drawing order).
    static final class Store {
        private final TreeMap<Long, String> lines = new TreeMap<>(), dots = new TreeMap<>();
        void clear() { lines.clear(); dots.clear(); }
        void apply(Sent s) {
            if (s.reset) clear();
            if (s.gone != null && !s.gone.isEmpty()) for (String k : s.gone.split(",")) {
                try { Long n = Long.parseLong(k.trim()); lines.remove(n); dots.remove(n); } catch (NumberFormatException ignored) {}
            }
            put(lines, s.addLines);
            put(dots, s.addDots);
        }
        private static void put(TreeMap<Long, String> into, String text) {
            if (text == null || text.isEmpty()) return;
            int at = 0, n = text.length();
            while (at < n) {
                int end = text.indexOf('\n', at); if (end < 0) end = n;
                int tab = text.indexOf('\t', at);
                if (tab > at && tab < end) {
                    try { into.put(Long.parseLong(text.substring(at, tab)), text.substring(tab + 1, end)); } catch (NumberFormatException ignored) {}
                }
                at = end + 1;
            }
        }
        String linesText() { return text(lines); }
        String dotsText() { return text(dots); }
        private static String text(TreeMap<Long, String> m) {
            int size = 48;
            for (String f : m.values()) size += f.length() + 1;
            StringBuilder b = new StringBuilder(size).append("{\"type\":\"FeatureCollection\",\"features\":[");
            boolean first = true;
            for (Map.Entry<Long, String> e : m.entrySet()) { if (!first) b.append(','); b.append(e.getValue()); first = false; }
            return b.append("]}").toString();
        }
    }
}
