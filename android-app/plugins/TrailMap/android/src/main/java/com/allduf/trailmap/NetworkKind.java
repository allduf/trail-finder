package com.allduf.trailmap;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import com.getcapacitor.JSObject;

// Whether the phone is on Wi-Fi (or wired) with no data limits, for the home area that saves itself (offline.js
// homeCheck, alex 2026-11-29), the same answer as the iPhone's NetworkKind.swift: an unmetered network (not cellular, not
// a phone's hotspot) and Data Saver not limiting the app. TrailMap.network() returns it.
final class NetworkKind {
    private NetworkKind() {}

    static JSObject now(Context ctx) {
        JSObject r = new JSObject();
        boolean online = false, wifi = false;
        try {
            ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
            Network n = cm == null ? null : cm.getActiveNetwork();
            NetworkCapabilities c = n == null ? null : cm.getNetworkCapabilities(n);
            if (c != null && c.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)) {
                online = true;
                wifi = c.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)
                    && cm.getRestrictBackgroundStatus() != ConnectivityManager.RESTRICT_BACKGROUND_STATUS_ENABLED;
            }
        } catch (Exception e) { /* not known: no */ }
        r.put("online", online);
        r.put("wifi", wifi);
        return r;
    }
}
