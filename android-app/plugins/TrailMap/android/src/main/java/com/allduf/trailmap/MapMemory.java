package com.allduf.trailmap;

import android.content.Context;

import org.maplibre.android.offline.OfflineManager;
import org.maplibre.android.storage.FileSource;

// How much map the phone keeps after it's seen (alex 2026-11-29: "make the app a bit bigger so it lag less on the phone
// when the signal is weak"). MapLibre keeps the map pictures, heights and data it downloads in its own store and uses
// them again before the network; its default is 50 MB, which a day of moving around one area fills, so places seen
// last week downloaded again. Up to 500 MB now, oldest dropped first, smaller when the phone is short of space.
// Saved offline areas (OfflinePacks.java) are kept apart and never count toward it. Set once per app start, after
// MapLibre.getInstance. The same sizes as the iPhone's MapMemory.swift.
final class MapMemory {
    private static boolean done = false, running = false;
    static final long BIG = 500L * 1024 * 1024, MID = 200L * 1024 * 1024, SMALL = 50L * 1024 * 1024;

    private MapMemory() {}

    // The size for this much free space: 500 MB with over 4 GB free, 200 MB with over 1.5 GB, else MapLibre's own 50 MB.
    static long size(long free) {
        return free > 4_000_000_000L ? BIG : free > 1_500_000_000L ? MID : SMALL;
    }

    // MapLibre's map store, never paused in the background. Each map's onStop and each saved area's download lower
    // MapLibre's count of users of the store, and at zero it pauses the store on the main thread, waiting until the
    // store's own thread has finished what it is doing (a big write or delete of a saved area can take seconds): the app
    // stops answering. The iPhone was ended for it (alex's build 332, 2026-12-13 3:57 PM: 0x8BADF00D in
    // -[MLNOfflineStorage pauseFileSource:]; MapMemory.swift store). One use of our own that never ends keeps the count
    // above zero (upstream MapLibre keeps it balanced, so this is a guard on the fork the app uses). Main thread, after
    // MapLibre.getInstance.
    static void keepRunning(Context ctx) {
        if (running) return;
        try {
            FileSource.getInstance(ctx.getApplicationContext()).activate();
            running = true;   // asked again next time if MapLibre wasn't ready
        } catch (Throwable e) {
            android.util.Log.w("TrailMap", "map store keep-running failed", e);
        }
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
