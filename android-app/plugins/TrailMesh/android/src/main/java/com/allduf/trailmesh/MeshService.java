package com.allduf.trailmesh;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

// Keeps riding together going with the screen off (Android only allows that from a "foreground service", which shows
// a notification). Runs while this phone shares with its group or a radio is linked; tapping it opens the app.
public class MeshService extends Service {
    private static final String CHANNEL = "nearby";
    // In French on a French phone (full French check 2026-12-18): the channel's name and line in Android's settings.
    private static final boolean FR = "fr".equals(java.util.Locale.getDefault().getLanguage());
    private static final int ID = 4721;
    private static boolean on = false;

    static void start(Context ctx) {
        try {
            ContextCompat.startForegroundService(ctx, new Intent(ctx, MeshService.class));
        } catch (Exception ignored) {
            // Android refused (the app wasn't on screen): it still works while the app is open.
        }
    }

    static void stop(Context ctx) {
        if (!on) return;
        ctx.stopService(new Intent(ctx, MeshService.class));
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
            // Made again when its name changed (a phone switched to French keeps the English name otherwise).
            NotificationChannel had = nm == null ? null : nm.getNotificationChannel(CHANNEL);
            if (nm != null && (had == null || !(FR ? "Groupe sans signal" : "Ride together").contentEquals(had.getName()))) {
                NotificationChannel ch = new NotificationChannel(CHANNEL, FR ? "Groupe sans signal" : "Ride together", NotificationManager.IMPORTANCE_LOW);
                ch.setDescription(FR ? "S'affiche pendant que Trail Finder partage votre position avec votre groupe par Bluetooth." : "Shows while Trail Finder shares your location with your group over Bluetooth.");
                ch.setShowBadge(false);
                nm.createNotificationChannel(ch);
            }
        }
        String[] text = MeshEngine.get(ctx).notificationText();
        Intent open = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        PendingIntent tap = open == null ? null : PendingIntent.getActivity(ctx, 1, open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        int icon = ctx.getResources().getIdentifier("ic_stat_ride", "drawable", ctx.getPackageName());
        return new NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(icon != 0 ? icon : android.R.drawable.stat_sys_data_bluetooth)
            .setContentTitle(text[0])
            .setContentText(text[1])
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setContentIntent(tap)
            .build();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                int type = ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE;
                if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
                    type |= ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION;
                }
                startForeground(ID, build(this), type);
            } else if (Build.VERSION.SDK_INT >= 29) {
                startForeground(ID, build(this), ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE | ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            } else {
                startForeground(ID, build(this));
            }
            on = true;
        } catch (Exception e) {
            on = false;
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!MeshEngine.get(this).busy()) { stopSelf(); return START_NOT_STICKY; }
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        on = false;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
