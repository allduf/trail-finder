package com.allduf.trailgps;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

// Keeps Trail Finder running with the screen off while a ride records or live location is on, so the GPS keeps going
// (Android only allows that from a "foreground service", which must show a notification). The notification shows the
// ride: km and climb, the trail you're on, or the next turn with directions (GpsEngine.notificationText), like the
// iPhone's lock screen. Tapping it opens the app.
public class RideService extends Service {
    private static final String CHANNEL = "ride";
    // In French on a French phone (full French check 2026-12-18): the channel's name and line in Android's settings.
    private static final boolean FR = "fr".equals(java.util.Locale.getDefault().getLanguage());
    private static final String CHANNEL_NAME = FR ? "Enregistrement de sortie et position en direct" : "Trip recording and live location";
    private static final int ID = 4711;
    private static boolean on = false;

    static void start(Context ctx) {
        try {
            ContextCompat.startForegroundService(ctx, new Intent(ctx, RideService.class));
        } catch (Exception ignored) {
            // Android refused (the app wasn't on screen): the GPS still runs while the app is open.
        }
    }

    static void stop(Context ctx) {
        if (!on) return;
        ctx.stopService(new Intent(ctx, RideService.class));
    }

    static void refresh(Context ctx) {
        if (!on) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            try { nm.notify(ID, build(ctx)); } catch (Exception ignored) {}
        }
    }

    private static Notification build(Context ctx) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            // Made again when its name changed, so phones that had the old "Ride recording" name get the new one.
            NotificationChannel had = nm == null ? null : nm.getNotificationChannel(CHANNEL);
            if (nm != null && (had == null || !CHANNEL_NAME.contentEquals(had.getName()))) {
                NotificationChannel ch = new NotificationChannel(CHANNEL, CHANNEL_NAME, NotificationManager.IMPORTANCE_LOW);
                ch.setDescription(FR ? "S'affiche pendant que Trail Finder enregistre une sortie ou partage votre position." : "Shows while Trail Finder records a trip or shares your location.");
                ch.setShowBadge(false);
                nm.createNotificationChannel(ch);
            }
        }
        String[] text = GpsEngine.get(ctx).notificationText();
        Intent open = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        PendingIntent tap = open == null ? null : PendingIntent.getActivity(ctx, 0, open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        int icon = ctx.getResources().getIdentifier("ic_stat_ride", "drawable", ctx.getPackageName());
        return new NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(icon != 0 ? icon : android.R.drawable.ic_menu_mylocation)
            .setContentTitle(text[0])
            .setContentText(text[1])
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setShowWhen(GpsEngine.get(ctx).actOn)
            .setCategory(NotificationCompat.CATEGORY_NAVIGATION)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setContentIntent(tap)
            .build();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(ID, build(this), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            else startForeground(ID, build(this));
            on = true;
        } catch (Exception e) {
            // No location permission any more, or Android said no: stop quietly (the page's GPS still works on screen).
            on = false;
            stopSelf();
            return START_NOT_STICKY;
        }
        GpsEngine gps = GpsEngine.get(this);
        // Started again by Android after it closed the app mid-ride (intent null): carry on recording into the same file.
        if (intent == null) gps.resumeIfRecording();
        if (!gps.running) { stopSelf(); return START_NOT_STICKY; }
        // Sticky while a ride records, so Android starts it again if it has to close the app (alex 2026-12-05).
        return gps.recording ? START_STICKY : START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        on = false;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
