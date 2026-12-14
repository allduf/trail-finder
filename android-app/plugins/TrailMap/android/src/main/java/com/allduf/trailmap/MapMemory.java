package com.allduf.trailmap;

import android.content.Context;

import org.maplibre.android.offline.OfflineManager;

// How much map the phone keeps after it's seen (alex 2026-11-29: "make the app a bit bigger so it lag less on the phone
// when the signal is weak"). MapLibre keeps the map pictures, heights and data it downloads in its own store and uses
// them again before the network; its default is 50 MB, which a day of moving around one area fills, so places seen
// last week downloaded again. Up to 500 MB now, oldest dropped first, smaller when the phone is short of space.
// Saved offline areas (OfflinePacks.java) are kept apart and never count toward it. Set once per app start, after
// MapLibre.getInstance. The same sizes as the iPhone's MapMemory.swift.
final class MapMemory {
    private static boolean done = false;
    static final long BIG = 500L * 1024 * 1024, MID = 200L * 1024 * 1024, SMALL = 50L * 1024 * 1024;

    private MapMemory() {}

    // The size for this much free space: 500 MB with over 4 GB free, 200 MB with over 1.5 GB, else MapLibre's own 50 MB.
    static long size(long free) {
        return free > 4_000_000_000L ? BIG : free > 1_500_000_000L ? MID : SMALL;
    }

    static void setUp(Context ctx) {
        if (done) return;
        done = true;
        try {
            long free = ctx.getFilesDir().getUsableSpace();
            OfflineManager.getInstance(ctx).setMaximumAmbientCacheSize(size(free), new OfflineManager.FileSourceCallback() {
                @Override public void onSuccess() {}
                @Override public void onError(String message) {}
            });
        } catch (Throwable ignored) {
            // MapLibre's own 50 MB stays.
        }
    }
}
