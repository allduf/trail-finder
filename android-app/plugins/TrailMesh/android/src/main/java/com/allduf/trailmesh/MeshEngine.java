package com.allduf.trailmesh;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattServer;
import android.bluetooth.BluetoothGattServerCallback;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.AdvertiseCallback;
import android.bluetooth.le.AdvertiseData;
import android.bluetooth.le.AdvertiseSettings;
import android.bluetooth.le.BluetoothLeAdvertiser;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanRecord;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelUuid;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONArray;
import org.json.JSONObject;

// Phone to phone over Bluetooth, the same wire format as the iPhone (ios-app/plugins/TrailMesh Mesh.swift, where the
// format is written out), so iPhones and Android phones in the same group ride together. Every phone serves its own
// riders (GATT server + advert) and reads the phones it finds (GATT client). Radio.java does the Meshtastic radio.
// Everything runs on the main thread (Bluetooth callbacks are posted to it). The caller checks permissions first.
@SuppressLint("MissingPermission")
public class MeshEngine {
    static final UUID SERVICE = UUID.fromString("7f3b0001-5a1e-4c2b-9e7a-54524c464e44");
    static final UUID POS = UUID.fromString("7f3b0002-5a1e-4c2b-9e7a-54524c464e44");
    static final UUID TICK = UUID.fromString("7f3b0003-5a1e-4c2b-9e7a-54524c464e44");
    static final UUID INV = UUID.fromString("7f3b0004-5a1e-4c2b-9e7a-54524c464e44");
    static final UUID CCCD = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");
    static final int MAX_HOPS = 3, MAX_PEERS = 12;
    static final long KEEP_S = 3 * 3600;

    interface Emit { void emit(String name, JSONObject data); }

    static class Rider {
        String id, name; double lat, lon; long at; int hops, batt;
        boolean hasMeet; double meetLat, meetLon; long meetAt;
    }

    // A phone being read, with its own queue: Android does one Bluetooth step at a time per link
    class Link {
        final BluetoothDevice dev;
        BluetoothGatt gatt;
        BluetoothGattCharacteristic pos, tick, inv;
        final ArrayDeque<Runnable> ops = new ArrayDeque<>();
        boolean busy, connected, ok, invRead, auto;   // auto: waiting with autoConnect
        long seen;
        Link(BluetoothDevice d) { dev = d; seen = now(); }
        void queue(Runnable r) { ops.add(r); next(); }
        int opN = 0;
        void next() {
            if (busy || ops.isEmpty() || gatt == null) return;
            busy = true;
            Runnable r = ops.poll();
            final int n = ++opN;
            // a step whose answer never comes would block this link for good: give up on it after 10 s
            main.postDelayed(() -> { if (busy && opN == n) done(); }, 10000);
            try { r.run(); } catch (Exception e) { busy = false; next(); }
        }
        void done() { busy = false; next(); }
    }

    private static MeshEngine one;
    static synchronized MeshEngine get(Context ctx) {
        if (one == null) one = new MeshEngine(ctx.getApplicationContext());
        return one;
    }

    final Context ctx;
    final Handler main = new Handler(Looper.getMainLooper());
    final Radio radio;
    Emit emit;
    private final BluetoothManager bm;
    private BluetoothGattServer server;
    private BluetoothGattCharacteristic posC, tickC, invC;
    private BluetoothLeAdvertiser advertiser;
    private boolean advertising;
    private BluetoothLeScanner scanner;
    private boolean scanning;
    private final Map<String, Link> peers = new HashMap<>();
    private final Map<String, String> peerInvite = new HashMap<>();
    private final Map<String, JoinWait> joinWait = new HashMap<>();
    private final List<BluetoothDevice> subscribed = new ArrayList<>();
    private final Map<String, Long> ignored = new HashMap<>();   // other groups' phones, left alone for 10 minutes
    private final Map<String, Integer> torn = new HashMap<>();   // reads that failed while the packet changed, in a row
    private final Map<String, byte[]> servedPos = new java.util.concurrent.ConcurrentHashMap<>(); // the packet each reader started on (long reads come in parts)
    private long lastScan = 0;
    private boolean btWatch = false;

    interface JoinWait { void done(String grp, String name); }

    private String grp = "", myId = "", myName = "";
    private byte[] key, gid;
    boolean sharing = false;
    private boolean saver = false, looking = false;
    private Location myFix;
    private boolean hasMyMeet; private double myMeetLat, myMeetLon; private long myMeetAt;
    private final Map<String, Rider> riders = new HashMap<>();
    private byte[] posData = new byte[0], invData = new byte[0];
    private int tickN = 0;
    private long lastBuilt = 0, inviteUntil = 0;
    private LocationManager lm;
    private boolean gpsOn = false;
    private final SecureRandom rnd = new SecureRandom();

    private MeshEngine(Context c) {
        ctx = c;
        bm = (BluetoothManager) c.getSystemService(Context.BLUETOOTH_SERVICE);
        radio = new Radio(this);
        main.postDelayed(sweep, 15000);
    }

    static long now() { return System.currentTimeMillis() / 1000; }
    BluetoothAdapter adapter() { return bm == null ? null : bm.getAdapter(); }
    boolean btOn() { BluetoothAdapter a = adapter(); return a != null && a.isEnabled(); }
    boolean busy() { return sharing || radio.savedId() != null; }
    void say(String name, JSONObject o) { if (emit != null) emit.emit(name, o == null ? new JSONObject() : o); }

    JSONObject status() {
        JSONObject o = new JSONObject();
        try {
            BluetoothAdapter a = adapter();
            o.put("bt", a == null || !ctx.getPackageManager().hasSystemFeature("android.hardware.bluetooth_le") ? "unsupported" : a.isEnabled() ? "on" : "off");
            o.put("on", sharing);
            int near = 0;
            for (Link l : peers.values()) if (l.ok && now() - l.seen < 180) near++;
            o.put("phones", near);
            o.put("radio", radio.state);
            o.put("radioName", radio.name());
            o.put("radioId", radio.savedId() == null ? "" : radio.savedId());
            o.put("invite", inviteUntil > now());
            o.put("fix", myFix == null ? -1 : Math.max(0, System.currentTimeMillis() - myFix.getTime()) / 1000);
        } catch (Exception ignored) {}
        return o;
    }

    String[] notificationText() {
        int n = 0;
        for (Rider r : riders.values()) if (now() - r.at < 180) n++;
        // In Canadian French when the phone is in French (the notification shows before any page is open).
        boolean fr = "fr".equals(java.util.Locale.getDefault().getLanguage());
        String title = sharing ? (fr ? "Groupe sans signal" : "Riding together") : (fr ? "Radio reliée" : "Radio linked");
        String text = sharing
            ? (n == 0 ? (fr ? "Partage de votre position avec votre groupe par Bluetooth" : "Sharing your location with your group over Bluetooth")
                : n == 1 ? (fr ? "1 personne à proximité" : "1 rider nearby") : n + (fr ? " personnes à proximité" : " riders nearby"))
            : radio.name().isEmpty() ? (fr ? "Radio Meshtastic" : "Meshtastic radio") : radio.name();
        return new String[] { title, text };
    }

    // ---------- from the page ----------
    void start(String g, String id, String name, boolean s) {
        if (!g.equals(grp)) { riders.clear(); ignored.clear(); }
        watchBt();
        grp = g; myId = new String(cut(id, 16), StandardCharsets.UTF_8); myName = name; saver = s;   // id: same byte cut as the wire and the iPhone (Fable C7)
        key = sha("tf-nearby-key:" + g);
        gid = Arrays.copyOf(sha("tf-nearby-gid:" + g), 4);
        sharing = true;
        gps(true);
        serve();
        advertise();
        scan();
        rebuild(true);
        // links made before sharing (the leader a joiner just tapped): follow them now
        for (Link l : peers.values()) if (l.connected && l.gatt != null) follow(l);
        MeshService.start(ctx);
        say("status", status());
    }

    void stop() {
        sharing = false;
        hasMyMeet = false;
        inviteUntil = 0;
        posData = new byte[0]; invData = new byte[0];
        if (!radio.linked()) gps(false);
        advertise();
        for (Link l : new ArrayList<>(peers.values())) drop(l);
        peers.clear();
        peerInvite.clear();
        ignored.clear();
        servedPos.clear();
        scan();
        if (!busy()) MeshService.stop(ctx); else MeshService.refresh(ctx);
        say("status", status());
    }

    void setSaver(boolean on) { saver = on; if (gpsOn) { gps(false); gps(true); } }

    void meet(double lat, double lon) {
        // taken back: 0, 0 with the time, so the others drop theirs too
        boolean ok = !Double.isNaN(lat) && !Double.isNaN(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
        hasMyMeet = true;
        myMeetLat = ok ? lat : 0; myMeetLon = ok ? lon : 0; myMeetAt = now();
        rebuild(true);
    }

    JSONArray riderList() {
        JSONArray a = new JSONArray();
        try {
            for (Rider r : riders.values()) {
                JSONObject o = new JSONObject();
                o.put("id", r.id); o.put("name", r.name); o.put("lat", r.lat); o.put("lon", r.lon);
                o.put("at", r.at * 1000); o.put("hops", r.hops);
                if (r.batt <= 100) o.put("batt", r.batt);
                if (r.hasMeet) {
                    JSONObject m = new JSONObject();
                    if (r.meetLat == 0 && r.meetLon == 0) m.put("clear", true);
                    else { m.put("lat", r.meetLat); m.put("lon", r.meetLon); }
                    m.put("at", r.meetAt * 1000);
                    o.put("meet", m);
                }
                a.put(o);
            }
        } catch (Exception ignored) {}
        return a;
    }

    void invite(boolean open, String name, String g) {
        inviteUntil = open ? now() + 180 : 0;
        invData = new byte[0];
        if (open) {
            try {
                JSONObject o = new JSONObject();
                o.put("n", name.length() > 24 ? name.substring(0, 24) : name);
                o.put("g", g);
                invData = o.toString().getBytes(StandardCharsets.UTF_8);
            } catch (Exception ignored) {}
        }
        serve();
        advertise();
        say("status", status());
    }

    void look(boolean on) {
        looking = on;
        if (on) {
            peerInvite.clear();
            ignored.clear();
            for (Link l : peers.values()) l.invRead = false;
            watchBt();
        }
        main.removeCallbacks(lookLoop);
        if (on) main.postDelayed(lookLoop, 5000);
        scan();
    }

    // while looking, read the phones already found again every 5 s (a leader may open or close its invite after the
    // first read), the same as the iPhone (Fable second pass N1)
    private final Runnable lookLoop = new Runnable() {
        @Override public void run() {
            if (!looking) return;
            if (!sharing) for (Link l : peers.values()) if (l.gatt == null) { l.invRead = false; connect(l, false); }
            main.postDelayed(this, 5000);
        }
    };

    void join(String peer, JoinWait w) {
        Link l = peers.get(peer);
        if (l == null) { w.done(null, null); return; }
        joinWait.put(peer, w);
        if (l.connected && l.inv != null) readInv(l);
        else if (l.gatt == null) connect(l);
        main.postDelayed(() -> { JoinWait x = joinWait.remove(peer); if (x != null) x.done(null, null); }, 12000);
    }

    // ---------- GPS ----------
    private final LocationListener gpsListener = new LocationListener() {
        @Override public void onLocationChanged(Location l) {
            if (l.hasAccuracy() && l.getAccuracy() > 200) return;
            // a network fix never replaces a GPS fix under 30 s old
            if (!LocationManager.GPS_PROVIDER.equals(l.getProvider()) && myFix != null && LocationManager.GPS_PROVIDER.equals(myFix.getProvider())
                && System.currentTimeMillis() - myFix.getTime() < 30000) return;
            myFix = l;
            rebuild(false);
            radio.fix(l);
        }
        @Override public void onProviderEnabled(String p) {}
        @Override public void onProviderDisabled(String p) {}
        @Override public void onStatusChanged(String p, int s, android.os.Bundle b) {}
    };

    void gps(boolean on) {
        if (lm == null) lm = (LocationManager) ctx.getSystemService(Context.LOCATION_SERVICE);
        if (lm == null) return;
        try {
            if (on && !gpsOn) {
                long ms = saver ? 30000 : 5000;
                float m = 0;   // a rider standing still keeps a fresh fix time (no red "No contact")
                // Each provider on its own: with only approximate location allowed the GPS one throws, and the network
                // one was never asked, so nothing of ours went out (ADV bug hunt G9, 2026-12-17).
                boolean any = false;
                try { if (lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) { lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, ms, m, gpsListener, Looper.getMainLooper()); any = true; } } catch (SecurityException ignored) {}
                try { if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) { lm.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, ms, m, gpsListener, Looper.getMainLooper()); any = true; } } catch (SecurityException ignored) {}
                gpsOn = any;
            } else if (!on && gpsOn) {
                lm.removeUpdates(gpsListener);
                gpsOn = false;
            }
        } catch (SecurityException ignored) {
            // no location permission: other phones still pass theirs on, ours waits
        }
    }

    private int battery() {
        try {
            Intent b = ctx.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            if (b == null) return 255;
            int level = b.getIntExtra(BatteryManager.EXTRA_LEVEL, -1), scale = b.getIntExtra(BatteryManager.EXTRA_SCALE, -1);
            return level < 0 || scale <= 0 ? 255 : Math.round(level * 100f / scale);
        } catch (Exception e) { return 255; }
    }

    // ---------- this phone's riders, served to the others ----------
    void rebuild(boolean force) {
        if (!sharing || key == null) return;
        long t = now();
        if (!force && t - lastBuilt < (saver ? 30 : 10)) return;
        lastBuilt = t;
        List<Rider> list = new ArrayList<>();
        if (myFix != null) {
            Rider me = new Rider();
            me.id = myId; me.name = myName; me.lat = myFix.getLatitude(); me.lon = myFix.getLongitude();
            me.at = myFix.getTime() / 1000; me.hops = 0; me.batt = battery();
            me.hasMeet = hasMyMeet && t - myMeetAt < 3600; me.meetLat = myMeetLat; me.meetLon = myMeetLon; me.meetAt = myMeetAt;
            list.add(me);
        }
        List<Rider> others = new ArrayList<>();
        for (Rider r : riders.values()) if (r.hops < MAX_HOPS && !r.id.equals(myId) && t - r.at < KEEP_S) others.add(r);
        others.sort((a, b) -> Long.compare(b.at, a.at));
        for (int i = 0; i < Math.min(8, others.size()); i++) {
            Rider r = others.get(i), c = new Rider();
            c.id = r.id; c.name = r.name; c.lat = r.lat; c.lon = r.lon; c.at = r.at; c.hops = r.hops + 1; c.batt = r.batt;
            c.hasMeet = r.hasMeet && t - r.meetAt < 3600; c.meetLat = r.meetLat; c.meetLon = r.meetLon; c.meetAt = r.meetAt;
            list.add(c);
        }
        ByteBuffer b = ByteBuffer.allocate(512);
        b.put((byte) 0);
        int n = 0;
        for (Rider r : list) {
            byte[] id = cut(r.id, 16), nm = cut(r.name, 24);
            int size = 2 + id.length + nm.length + 15 + (r.hasMeet ? 12 : 0);
            if (b.position() + size > 460) break;
            b.put((byte) id.length).put(id).put((byte) nm.length).put(nm);
            b.putInt((int) Math.round(r.lat * 1e7)).putInt((int) Math.round(r.lon * 1e7)).putInt((int) r.at);
            b.put((byte) r.hops).put((byte) Math.max(0, Math.min(255, r.batt))).put((byte) (r.hasMeet ? 1 : 0));
            if (r.hasMeet) b.putInt((int) Math.round(r.meetLat * 1e7)).putInt((int) Math.round(r.meetLon * 1e7)).putInt((int) r.meetAt);
            n++;
        }
        b.put(0, (byte) n);
        byte[] plain = Arrays.copyOf(b.array(), b.position());
        try {
            byte[] nonce = new byte[12];
            rnd.nextBytes(nonce);
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, nonce));
            byte[] ct = c.doFinal(plain);
            ByteBuffer env = ByteBuffer.allocate(7 + 12 + ct.length);
            env.put((byte) 0x54).put((byte) 0x46).put((byte) 1).put(gid).put(nonce).put(ct);
            posData = env.array();
        } catch (Exception e) { return; }
        tickN = (tickN + 1) & 0xff;
        notifyTick();
    }

    private void heard(byte[] env, Link from) {
        if (key == null || env == null || env.length < 7 + 12 + 16) return;
        byte[] p = null;
        boolean ours = env[0] == 0x54 && env[1] == 0x46 && env[2] == 1 && Arrays.equals(Arrays.copyOfRange(env, 3, 7), gid);
        if (ours) {
            try {
                Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
                c.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, Arrays.copyOfRange(env, 7, 19)));
                p = c.doFinal(Arrays.copyOfRange(env, 19, env.length));
            } catch (Exception e) { p = null; }
            if (p == null) {
                // our group, but a read torn by an update between parts: read again shortly, never ignore
                String a = from.dev.getAddress();
                int n = torn.containsKey(a) ? torn.get(a) + 1 : 1;
                torn.put(a, n);
                if (n <= 3 && from.pos != null) main.postDelayed(() -> { if (from.gatt != null) from.queue(() -> { if (!from.gatt.readCharacteristic(from.pos)) from.done(); }); }, 1000);
                return;
            }
            torn.remove(from.dev.getAddress());
        }
        if (p == null) {
            // another group's phone: let go of it for 10 minutes, so it takes no link slot
            ignored.put(from.dev.getAddress(), now());
            drop(from);
            peers.remove(from.dev.getAddress());
            return;
        }
        from.seen = now();
        from.ok = true;
        if (p.length == 0) return;
        ByteBuffer b = ByteBuffer.wrap(p);
        int count = b.get() & 0xff;
        boolean changed = false;
        long t = now();
        try {
            for (int k = 0; k < count; k++) {
                Rider r = new Rider();
                byte[] id = new byte[b.get() & 0xff]; b.get(id);
                byte[] nm = new byte[b.get() & 0xff]; b.get(nm);
                r.id = new String(id, StandardCharsets.UTF_8); r.name = new String(nm, StandardCharsets.UTF_8);
                r.lat = b.getInt() / 1e7; r.lon = b.getInt() / 1e7; r.at = b.getInt() & 0xffffffffL;
                r.hops = b.get() & 0xff; r.batt = b.get() & 0xff;
                int flags = b.get() & 0xff;
                if ((flags & 1) == 1) { r.hasMeet = true; r.meetLat = b.getInt() / 1e7; r.meetLon = b.getInt() / 1e7; r.meetAt = b.getInt() & 0xffffffffL; }
                if (r.id.equals(myId) || Math.abs(r.lat) > 90 || Math.abs(r.lon) > 180 || r.at > t + 600) continue;
                Rider old = riders.get(r.id);
                if (old != null && old.at >= r.at && (old.hasMeet ? old.meetAt : 0) >= (r.hasMeet ? r.meetAt : 0)) continue;
                if (old != null && !r.hasMeet && old.hasMeet) { r.hasMeet = true; r.meetLat = old.meetLat; r.meetLon = old.meetLon; r.meetAt = old.meetAt; }
                riders.put(r.id, r);
                changed = true;
            }
        } catch (Exception ignored) { /* cut short: keep what was read */ }
        if (changed) {
            JSONObject o = new JSONObject();
            try { o.put("list", riderList()); } catch (Exception ignored) {}
            say("riders", o);
            MeshService.refresh(ctx);
            rebuild(false);
        }
    }

    private final Runnable sweep = new Runnable() {
        @Override public void run() {
            long t = now();
            riders.values().removeIf((r) -> t - r.at > KEEP_S);
            ignored.values().removeIf((v) -> t - v > 600);
            if (inviteUntil > 0 && t > inviteUntil) invite(false, "", "");
            // group phones stay (Android links them again by itself); phones never heard from after 10 min go
            for (Link l : new ArrayList<>(peers.values())) if (!l.ok && t - l.seen > 600) { drop(l); peers.remove(l.dev.getAddress()); }
            // Android turns a scan running 30 min into a weak one: start it again every 20 min
            if ((sharing || looking) && t - lastScan > 1200) scan();
            if (sharing) { rebuild(false); say("status", status()); }
            main.postDelayed(this, 15000);
        }
    };

    // ---------- serving (GATT server + advert) ----------
    private void serve() {
        if (server != null || !btOn() || bm == null) return;
        try {
            server = bm.openGattServer(ctx, serverCb);
            if (server == null) return;
            BluetoothGattService s = new BluetoothGattService(SERVICE, BluetoothGattService.SERVICE_TYPE_PRIMARY);
            posC = new BluetoothGattCharacteristic(POS, BluetoothGattCharacteristic.PROPERTY_READ, BluetoothGattCharacteristic.PERMISSION_READ);
            tickC = new BluetoothGattCharacteristic(TICK, BluetoothGattCharacteristic.PROPERTY_READ | BluetoothGattCharacteristic.PROPERTY_NOTIFY, BluetoothGattCharacteristic.PERMISSION_READ);
            tickC.addDescriptor(new BluetoothGattDescriptor(CCCD, BluetoothGattDescriptor.PERMISSION_READ | BluetoothGattDescriptor.PERMISSION_WRITE));
            invC = new BluetoothGattCharacteristic(INV, BluetoothGattCharacteristic.PROPERTY_READ, BluetoothGattCharacteristic.PERMISSION_READ);
            s.addCharacteristic(posC); s.addCharacteristic(tickC); s.addCharacteristic(invC);
            server.addService(s);
        } catch (Exception e) { server = null; }
    }

    private final AdvertiseCallback advCb = new AdvertiseCallback() {
        @Override public void onStartSuccess(AdvertiseSettings s) { advertising = true; }
        @Override public void onStartFailure(int code) { advertising = code == ADVERTISE_FAILED_ALREADY_STARTED; }
    };

    private void advertise() {
        BluetoothAdapter a = adapter();
        if (a == null || !a.isEnabled()) return;
        if (advertiser == null) advertiser = a.getBluetoothLeAdvertiser();
        if (advertiser == null) return;
        boolean want = sharing || inviteUntil > now();
        try {
            if (advertising) { advertiser.stopAdvertising(advCb); advertising = false; }
            if (!want) return;
            AdvertiseSettings set = new AdvertiseSettings.Builder()
                .setAdvertiseMode(saver ? AdvertiseSettings.ADVERTISE_MODE_LOW_POWER : AdvertiseSettings.ADVERTISE_MODE_BALANCED)
                .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_HIGH)
                .setConnectable(true).build();
            AdvertiseData data = new AdvertiseData.Builder().addServiceUuid(new ParcelUuid(SERVICE)).setIncludeDeviceName(false).build();
            advertiser.startAdvertising(set, data, advCb);
        } catch (Exception ignored) {}
    }

    private void notifyTick() {
        if (server == null || tickC == null) return;
        byte[] v = new byte[] { (byte) tickN };
        for (BluetoothDevice d : new ArrayList<>(subscribed)) {
            try {
                if (Build.VERSION.SDK_INT >= 33) server.notifyCharacteristicChanged(d, tickC, false, v);
                else { tickC.setValue(v); server.notifyCharacteristicChanged(d, tickC, false); }
            } catch (Exception ignored) {}
        }
    }

    private final BluetoothGattServerCallback serverCb = new BluetoothGattServerCallback() {
        @Override public void onConnectionStateChange(BluetoothDevice d, int status, int state) {
            main.post(() -> {
                if (state == BluetoothProfile.STATE_DISCONNECTED) { subscribed.remove(d); return; }
                // A phone reading us is likely in the group: read it back over the same link
                if (state == BluetoothProfile.STATE_CONNECTED && sharing && !peers.containsKey(d.getAddress())
                    && !d.getAddress().equals(radio.address())) addPeer(d);
            });
        }
        @Override public void onCharacteristicReadRequest(BluetoothDevice d, int req, int offset, BluetoothGattCharacteristic c) {
            byte[] data = POS.equals(c.getUuid()) ? posData : INV.equals(c.getUuid()) ? invData : new byte[] { (byte) tickN };
            if (POS.equals(c.getUuid())) {
                if (offset == 0) servedPos.put(d.getAddress(), data);
                else { byte[] snap = servedPos.get(d.getAddress()); if (snap != null) data = snap; }
            }
            try {
                if (offset > data.length) { server.sendResponse(d, req, BluetoothGatt.GATT_INVALID_OFFSET, offset, null); return; }
                server.sendResponse(d, req, BluetoothGatt.GATT_SUCCESS, offset, Arrays.copyOfRange(data, offset, data.length));
            } catch (Exception ignored) {}
        }
        @Override public void onDescriptorWriteRequest(BluetoothDevice d, int req, BluetoothGattDescriptor desc, boolean prepared, boolean needed, int offset, byte[] value) {
            main.post(() -> {
                boolean on = value != null && value.length > 0 && value[0] != 0;
                subscribed.remove(d);
                if (on) subscribed.add(d);
            });
            try { if (needed) server.sendResponse(d, req, BluetoothGatt.GATT_SUCCESS, offset, value); } catch (Exception ignored) {}
        }
        @Override public void onDescriptorReadRequest(BluetoothDevice d, int req, int offset, BluetoothGattDescriptor desc) {
            try { server.sendResponse(d, req, BluetoothGatt.GATT_SUCCESS, 0, subscribed.contains(d) ? new byte[] { 1, 0 } : new byte[] { 0, 0 }); } catch (Exception ignored) {}
        }
    };

    // ---------- reading the others (scan + GATT client) ----------
    private final ScanCallback scanCb = new ScanCallback() {
        @Override public void onScanResult(int type, ScanResult r) { main.post(() -> found(r)); }
        @Override public void onBatchScanResults(List<ScanResult> rs) { main.post(() -> { for (ScanResult r : rs) found(r); }); }
        @Override public void onScanFailed(int code) { scanning = false; }
    };

    void scan() {
        BluetoothAdapter a = adapter();
        if (a == null || !a.isEnabled()) return;
        if (scanner == null) scanner = a.getBluetoothLeScanner();
        if (scanner == null) return;
        try {
            if (scanning) { scanner.stopScan(scanCb); scanning = false; }
            List<ScanFilter> f = new ArrayList<>();
            if (sharing || looking) f.add(new ScanFilter.Builder().setServiceUuid(new ParcelUuid(SERVICE)).build());
            if (radio.finding) f.add(new ScanFilter.Builder().setServiceUuid(new ParcelUuid(Radio.SERVICE)).build());
            if (f.isEmpty()) return;
            ScanSettings set = new ScanSettings.Builder()
                .setScanMode(looking || radio.finding ? ScanSettings.SCAN_MODE_LOW_LATENCY : saver ? ScanSettings.SCAN_MODE_LOW_POWER : ScanSettings.SCAN_MODE_BALANCED).build();
            scanner.startScan(f, set, scanCb);
            scanning = true;
            lastScan = now();
        } catch (Exception ignored) {}
    }

    private void found(ScanResult r) {
        ScanRecord rec = r.getScanRecord();
        List<ParcelUuid> ids = rec == null ? null : rec.getServiceUuids();
        if (ids != null && ids.contains(new ParcelUuid(Radio.SERVICE))) {
            radio.found(r.getDevice(), rec.getDeviceName() != null ? rec.getDeviceName() : r.getDevice().getName(), r.getRssi());
            return;
        }
        if (!(sharing || looking)) return;
        Link l = peers.get(r.getDevice().getAddress());
        if (l != null) {
            // read once while looking for a group: linked again only when Join asks for it
            if (l.gatt == null && (sharing || !l.invRead)) connect(l, false);
            // a group phone waited for with autoConnect is slow to link: it's in reach now, link it directly (N4)
            else if (l.gatt != null && !l.connected && l.auto && sharing) { drop(l); connect(l, true); }
            return;
        }
        addPeer(r.getDevice());
    }

    private void addPeer(BluetoothDevice d) {
        if (d.getAddress().equals(radio.address())) return;
        if (peers.size() >= MAX_PEERS) {
            // full: the longest-silent phone goes
            Link old = null;
            for (Link l : peers.values()) if (old == null || l.seen < old.seen) old = l;
            if (old == null || now() - old.seen < 180) return;
            drop(old); peers.remove(old.dev.getAddress());
        }
        Long ig = ignored.get(d.getAddress());
        if (!looking && ig != null && now() - ig < 600) return;
        Link l = new Link(d);
        peers.put(d.getAddress(), l);
        connect(l);
    }

    private void connect(Link l) { connect(l, false); }

    private void connect(Link l, boolean direct) {
        try {
            // a group phone heard before: autoConnect, so Android waits for it and links again when it's back;
            // direct when the scan just saw it
            boolean auto = !direct && l.ok && sharing;
            l.auto = auto;   // a direct attempt is left alone until it links or fails
            l.gatt = Build.VERSION.SDK_INT >= 23 ? l.dev.connectGatt(ctx, auto, clientCb(l), BluetoothDevice.TRANSPORT_LE) : l.dev.connectGatt(ctx, auto, clientCb(l));
        } catch (Exception e) { l.gatt = null; }
    }

    private void drop(Link l) {
        try { if (l.gatt != null) { l.gatt.disconnect(); l.gatt.close(); } } catch (Exception ignored) {}
        l.gatt = null; l.connected = false; l.busy = false; l.ops.clear();
    }

    // Subscribe to a phone's changes and read its riders
    private void follow(Link l) {
        BluetoothGatt g = l.gatt;
        if (g == null) return;
        if (l.tick != null) {
            l.queue(() -> {
                g.setCharacteristicNotification(l.tick, true);
                BluetoothGattDescriptor d = l.tick.getDescriptor(CCCD);
                boolean ok = false;
                if (d != null) {
                    if (Build.VERSION.SDK_INT >= 33) ok = g.writeDescriptor(d, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE) == 0;
                    else { d.setValue(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE); ok = g.writeDescriptor(d); }
                }
                if (!ok) l.done();
            });
        }
        if (l.pos != null) l.queue(() -> { if (!g.readCharacteristic(l.pos)) l.done(); });
    }

    // Bluetooth switched off and on again: start everything again (the old server, links and adverts are dead)
    void watchBt() {
        if (btWatch) return;
        btWatch = true;
        try {
            android.content.BroadcastReceiver rcv = new android.content.BroadcastReceiver() {
                @Override public void onReceive(Context c, Intent i) {
                    int st = i.getIntExtra(BluetoothAdapter.EXTRA_STATE, -1);
                    main.post(() -> {
                        if (st == BluetoothAdapter.STATE_OFF) {
                            try { if (server != null) server.close(); } catch (Exception ignored2) {}
                            server = null; advertiser = null; scanner = null; advertising = false; scanning = false;
                            for (Link l : new ArrayList<>(peers.values())) drop(l);
                            peers.clear(); subscribed.clear(); servedPos.clear();
                            radio.btOff();
                        } else if (st == BluetoothAdapter.STATE_ON) {
                            if (sharing || inviteUntil > now()) { serve(); advertise(); }
                            scan();
                            radio.reconnect();
                        }
                        say("status", status());
                    });
                }
            };
            IntentFilter f = new IntentFilter(BluetoothAdapter.ACTION_STATE_CHANGED);
            if (Build.VERSION.SDK_INT >= 33) ctx.registerReceiver(rcv, f, Context.RECEIVER_EXPORTED);
            else ctx.registerReceiver(rcv, f);
        } catch (Exception ignored2) {}
    }

    private void readInv(Link l) {
        l.queue(() -> { if (!l.gatt.readCharacteristic(l.inv)) l.done(); });
    }

    private BluetoothGattCallback clientCb(Link l) {
        return new BluetoothGattCallback() {
            @Override public void onConnectionStateChange(BluetoothGatt g, int status, int state) {
                main.post(() -> {
                    if (state == BluetoothProfile.STATE_CONNECTED) {
                        l.connected = true;
                        if (!g.requestMtu(517)) g.discoverServices();
                    } else if (state == BluetoothProfile.STATE_DISCONNECTED) {
                        drop(l);
                        if (!sharing) peers.remove(l.dev.getAddress());   // the scan finds it again when back in range
                        else if (l.ok && peers.get(l.dev.getAddress()) == l) connect(l);   // waits for it (autoConnect)
                        say("status", status());
                    }
                });
            }
            @Override public void onMtuChanged(BluetoothGatt g, int mtu, int status) { main.post(g::discoverServices); }
            @Override public void onServicesDiscovered(BluetoothGatt g, int status) {
                main.post(() -> {
                    BluetoothGattService s = g.getService(SERVICE);
                    if (s == null) { drop(l); return; }
                    l.pos = s.getCharacteristic(POS); l.tick = s.getCharacteristic(TICK); l.inv = s.getCharacteristic(INV);
                    if (sharing) follow(l);
                    if (l.inv != null && (looking || joinWait.containsKey(l.dev.getAddress()))) readInv(l);
                });
            }
            @Override public void onDescriptorWrite(BluetoothGatt g, BluetoothGattDescriptor d, int status) { main.post(l::done); }
            @Override public void onCharacteristicRead(BluetoothGatt g, BluetoothGattCharacteristic c, byte[] value, int status) {
                main.post(() -> { got(l, c.getUuid(), status == BluetoothGatt.GATT_SUCCESS ? value : null); l.done(); });
            }
            @SuppressWarnings("deprecation")
            @Override public void onCharacteristicRead(BluetoothGatt g, BluetoothGattCharacteristic c, int status) {
                if (Build.VERSION.SDK_INT >= 33) return;
                byte[] v = c.getValue();
                main.post(() -> { got(l, c.getUuid(), status == BluetoothGatt.GATT_SUCCESS ? v : null); l.done(); });
            }
            @Override public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c, byte[] value) {
                main.post(() -> changed(l, c));
            }
            @SuppressWarnings("deprecation")
            @Override public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c) {
                if (Build.VERSION.SDK_INT >= 33) return;
                main.post(() -> changed(l, c));
            }
        };
    }

    private void changed(Link l, BluetoothGattCharacteristic c) {
        if (!TICK.equals(c.getUuid()) || l.pos == null || l.gatt == null) return;
        l.seen = now();
        l.queue(() -> { if (!l.gatt.readCharacteristic(l.pos)) l.done(); });
    }

    private void got(Link l, UUID u, byte[] v) {
        if (POS.equals(u)) { if (v != null) heard(v, l); return; }
        if (!INV.equals(u)) return;
        String g = null, name = null;
        try {
            if (v != null && v.length > 0) {
                JSONObject o = new JSONObject(new String(v, StandardCharsets.UTF_8));
                g = o.optString("g", null); name = o.optString("n", null);
            }
        } catch (Exception ignored) {}
        String addr = l.dev.getAddress();
        l.invRead = true;
        JoinWait w = joinWait.remove(addr);
        if (w != null) { w.done(g, name); return; }
        if (looking) {
            // an open invite adds the leader; a closed one (empty read) takes it off the list (N2)
            if (g != null && name != null) peerInvite.put(addr, name); else peerInvite.remove(addr);
            JSONArray a = new JSONArray();
            try {
                for (Map.Entry<String, String> e : peerInvite.entrySet()) a.put(new JSONObject().put("peer", e.getKey()).put("name", e.getValue()));
                say("invites", new JSONObject().put("list", a));
            } catch (Exception ignored) {}
        }
        if (!sharing) { drop(l); }
    }

    // ---------- bytes ----------
    static byte[] sha(String s) {
        try { return MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)); }
        catch (Exception e) { return new byte[32]; }
    }

    // UTF-8, cut at a whole character
    static byte[] cut(String s, int max) {
        if (s == null) return new byte[0];
        ByteBuffer b = ByteBuffer.allocate(max);
        int i = 0;
        while (i < s.length()) {
            int cp = s.codePointAt(i);
            byte[] ch = new String(Character.toChars(cp)).getBytes(StandardCharsets.UTF_8);
            if (b.position() + ch.length > max) break;
            b.put(ch);
            i += Character.charCount(cp);
        }
        return Arrays.copyOf(b.array(), b.position());
    }
}
