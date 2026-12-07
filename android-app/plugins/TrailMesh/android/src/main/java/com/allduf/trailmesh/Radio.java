package com.allduf.trailmesh;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothProfile;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.location.Location;
import android.os.Build;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.security.SecureRandom;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONObject;

// A Meshtastic radio over Bluetooth, the same steps as the iPhone (ios-app/plugins/TrailMesh Radio.swift): ask for its
// setup (want_config_id), read FromRadio until empty, and again each time FromNum says there is more. Packets are kept
// as bytes for the page (nearby.js reads the positions). The phone's position is handed to the radio every 2 minutes.
@SuppressLint("MissingPermission")
public class Radio {
    static final UUID SERVICE = UUID.fromString("6ba1b218-15a8-461f-9fa8-5dcae273eafd");
    static final UUID TO = UUID.fromString("f75c76d2-129e-4dad-a1dd-7866124401e7");
    static final UUID FROM = UUID.fromString("2c55e69e-4993-11ed-b878-0242ac120002");
    static final UUID NUM = UUID.fromString("ed9da18c-a800-4f66-a670-aa7547e34453");

    interface Found { void done(JSONArray list); }

    private final MeshEngine mesh;
    private final SharedPreferences prefs;
    String state = "none";        // none, linking, linked, lost
    boolean finding = false;
    private BluetoothGatt gatt;
    private BluetoothGattCharacteristic toC, fromC;
    private boolean draining = false, again = false, busy = false;
    private final ArrayDeque<byte[]> writes = new ArrayDeque<>();
    private final List<byte[]> frames = new ArrayList<>();
    private long myNode = 0, lastPos = 0;
    private int fails = 0;   // failed reads in a row: at most 20 retries, then wait for the radio's next notice
    private final Map<String, Object[]> foundList = new LinkedHashMap<>();   // address -> { device, name, rssi }
    private final SecureRandom rnd = new SecureRandom();

    Radio(MeshEngine m) {
        mesh = m;
        prefs = m.ctx.getSharedPreferences("trailmesh", 0);
    }

    String savedId() { return prefs.getString("radioId", null); }
    String name() { return prefs.getString("radioName", ""); }
    String address() { return savedId() == null ? "" : savedId(); }
    boolean linked() { return "linked".equals(state); }

    void find(Found done) {
        foundList.clear();
        finding = true;
        mesh.scan();
        mesh.main.postDelayed(() -> {
            finding = false;
            mesh.scan();
            List<Object[]> l = new ArrayList<>(foundList.values());
            l.sort((a, b) -> Integer.compare((int) b[2], (int) a[2]));
            JSONArray a = new JSONArray();
            try {
                for (Object[] f : l) a.put(new JSONObject().put("id", ((BluetoothDevice) f[0]).getAddress()).put("name", f[1]).put("rssi", f[2]));
            } catch (Exception ignored) {}
            done.done(a);
        }, 6000);
    }

    void found(BluetoothDevice d, String n, int rssi) {
        if (!finding) return;
        foundList.put(d.getAddress(), new Object[] { d, n == null || n.isEmpty() ? "Meshtastic" : n, rssi });
    }

    void use(String id) {
        close();
        state = "none";
        if (id == null || id.isEmpty() || !BluetoothAdapter.checkBluetoothAddress(id)) {
            prefs.edit().remove("radioId").remove("radioName").apply();
            if (!mesh.sharing) mesh.gps(false);
            if (!mesh.busy()) MeshService.stop(mesh.ctx);
            mesh.say("status", mesh.status());
            return;
        }
        Object[] f = foundList.get(id);
        prefs.edit().putString("radioId", id).putString("radioName", f != null ? (String) f[1] : name()).apply();
        reconnect();
    }

    void reconnect() {
        String id = savedId();
        BluetoothAdapter a = mesh.adapter();
        if (id == null || gatt != null || a == null || !a.isEnabled()) return;
        mesh.watchBt();   // a rider with only a radio also needs Bluetooth off/on handled (N5)
        try {
            BluetoothDevice d = a.getRemoteDevice(id);
            state = "linking";
            // autoConnect: Android links again by itself whenever the radio is back in range
            gatt = Build.VERSION.SDK_INT >= 23 ? d.connectGatt(mesh.ctx, true, cb, BluetoothDevice.TRANSPORT_LE) : d.connectGatt(mesh.ctx, true, cb);
            MeshService.start(mesh.ctx);
        } catch (Exception e) { gatt = null; state = "none"; }
        mesh.say("status", mesh.status());
    }

    // Bluetooth off: the link is gone for good; reconnect() makes a new one when it's back on
    void btOff() {
        close();
        if (savedId() != null) state = "lost";
    }

    private void close() {
        stopBondWait();
        try { if (gatt != null) { gatt.disconnect(); gatt.close(); } } catch (Exception ignored) {}
        gatt = null; toC = null; fromC = null; myNode = 0; draining = false; busy = false; writes.clear();
    }

    JSONObject take() {
        JSONObject o = new JSONObject();
        JSONArray a = new JSONArray();
        for (byte[] f : frames) a.put(Base64.encodeToString(f, Base64.NO_WRAP));
        frames.clear();
        try { o.put("list", a); o.put("me", myNode); } catch (Exception ignored) {}
        return o;
    }

    // Raw ToRadio bytes (from the page, or the phone's position)
    boolean send(byte[] d) {
        if (!linked() || gatt == null || toC == null || d == null || d.length == 0 || d.length > 512) return false;
        writes.add(d);
        pump();
        return true;
    }

    // One Bluetooth step at a time: reads (draining) wait for writes and the other way round
    private void pump() {
        if (busy || gatt == null || toC == null) return;
        byte[] d = writes.poll();
        if (d != null) {
            busy = true;
            boolean ok;
            if (Build.VERSION.SDK_INT >= 33) ok = gatt.writeCharacteristic(toC, d, BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT) == 0;
            else { toC.setValue(d); toC.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT); ok = gatt.writeCharacteristic(toC); }
            if (!ok) { busy = false; pump(); }
            return;
        }
        if (draining && fromC != null) {
            busy = true;
            if (!gatt.readCharacteristic(fromC)) { busy = false; draining = false; }
        }
    }

    private void drain() {
        if (draining) { again = true; return; }
        draining = true;
        pump();
    }

    void fix(Location l) {
        long now = MeshEngine.now();
        if (!linked() || myNode == 0 || now - lastPos < 120) return;
        lastPos = now;
        ByteArrayOutputStream pos = new ByteArrayOutputStream();
        pos.write(0x0d); le32(pos, (int) Math.round(l.getLatitude() * 1e7));
        pos.write(0x15); le32(pos, (int) Math.round(l.getLongitude() * 1e7));
        if (l.hasAltitude()) { pos.write(0x18); varint(pos, (long) (int) Math.round(l.getAltitude())); }
        pos.write(0x25); le32(pos, (int) now);
        byte[] p = pos.toByteArray();
        ByteArrayOutputStream data = new ByteArrayOutputStream();
        data.write(0x08); data.write(0x03); data.write(0x12); varint(data, p.length); data.write(p, 0, p.length);
        byte[] dd = data.toByteArray();
        ByteArrayOutputStream pkt = new ByteArrayOutputStream();
        pkt.write(0x15); le32(pkt, (int) myNode);
        pkt.write(0x22); varint(pkt, dd.length); pkt.write(dd, 0, dd.length);
        pkt.write(0x35); le32(pkt, 1 + rnd.nextInt(0x7ffffffe));
        byte[] pp = pkt.toByteArray();
        ByteArrayOutputStream to = new ByteArrayOutputStream();
        to.write(0x0a); varint(to, pp.length); to.write(pp, 0, pp.length);
        send(to.toByteArray());
    }

    private final BluetoothGattCallback cb = new BluetoothGattCallback() {
        @Override public void onConnectionStateChange(BluetoothGatt g, int status, int st) {
            mesh.main.post(() -> {
                if (g != gatt) return;
                if (st == BluetoothProfile.STATE_CONNECTED) {
                    state = "linking";
                    if (!g.requestMtu(512)) g.discoverServices();
                } else if (st == BluetoothProfile.STATE_DISCONNECTED) {
                    draining = false; busy = false; writes.clear();
                    state = savedId() != null ? "lost" : "none";   // autoConnect links again when back in range
                }
                mesh.say("status", mesh.status());
            });
        }
        @Override public void onMtuChanged(BluetoothGatt g, int mtu, int status) { mesh.main.post(g::discoverServices); }
        @Override public void onServicesDiscovered(BluetoothGatt g, int status) {
            mesh.main.post(() -> {
                BluetoothGattService s = g.getService(SERVICE);
                if (s == null) return;
                // A radio never paired with this phone: pair first (Android shows the radio's PIN question),
                // and start once it is paired, so the first write and read don't fail half way (Fable B7)
                BluetoothDevice dev = g.getDevice();
                if (dev.getBondState() == BluetoothDevice.BOND_NONE && waitBond(g)) return;
                setup(g);
            });
        }
        @Override public void onDescriptorWrite(BluetoothGatt g, BluetoothGattDescriptor d, int status) { mesh.main.post(() -> { busy = false; pump(); }); }
        @Override public void onCharacteristicWrite(BluetoothGatt g, BluetoothGattCharacteristic c, int status) {
            mesh.main.post(() -> { busy = false; drain(); pump(); });
        }
        @Override public void onCharacteristicRead(BluetoothGatt g, BluetoothGattCharacteristic c, byte[] value, int status) {
            mesh.main.post(() -> read(status == BluetoothGatt.GATT_SUCCESS ? value : null));
        }
        @SuppressWarnings("deprecation")
        @Override public void onCharacteristicRead(BluetoothGatt g, BluetoothGattCharacteristic c, int status) {
            if (Build.VERSION.SDK_INT >= 33) return;
            byte[] v = c.getValue();
            mesh.main.post(() -> read(status == BluetoothGatt.GATT_SUCCESS ? (v != null ? v : new byte[0]) : null));
        }
        @Override public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c, byte[] value) { mesh.main.post(Radio.this::drain); }
        @SuppressWarnings("deprecation")
        @Override public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c) {
            if (Build.VERSION.SDK_INT >= 33) return;
            mesh.main.post(Radio.this::drain);
        }
    };

    private BroadcastReceiver bondRcv;

    // Asks Android to pair and calls setup() when pairing ends (paired, or refused: then the radio may not need it,
    // and a failed read retries). False when pairing could not start: go on without it.
    private boolean waitBond(BluetoothGatt g) {
        stopBondWait();
        BluetoothDevice dev = g.getDevice();
        bondRcv = new BroadcastReceiver() {
            @Override public void onReceive(Context c, Intent i) {
                BluetoothDevice d = i.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
                if (d == null || !d.getAddress().equals(dev.getAddress())) return;
                int st = i.getIntExtra(BluetoothDevice.EXTRA_BOND_STATE, BluetoothDevice.BOND_NONE);
                if (st == BluetoothDevice.BOND_BONDING) return;
                stopBondWait();
                if (g == gatt) setup(g);
            }
        };
        IntentFilter f = new IntentFilter(BluetoothDevice.ACTION_BOND_STATE_CHANGED);
        try {
            if (Build.VERSION.SDK_INT >= 33) mesh.ctx.registerReceiver(bondRcv, f, Context.RECEIVER_EXPORTED);
            else mesh.ctx.registerReceiver(bondRcv, f);
            if (dev.createBond()) {
                // no answer from pairing within 30 s: go on without it (a failed read retries)
                BroadcastReceiver mine = bondRcv;
                mesh.main.postDelayed(() -> { if (bondRcv == mine && mine != null) { stopBondWait(); if (g == gatt) setup(g); } }, 30000);
                return true;
            }
        } catch (Exception ignored) {}
        stopBondWait();
        return false;
    }

    private void stopBondWait() {
        if (bondRcv == null) return;
        try { mesh.ctx.unregisterReceiver(bondRcv); } catch (Exception ignored) {}
        bondRcv = null;
    }

    private void setup(BluetoothGatt g) {
        BluetoothGattService s = g.getService(SERVICE);
        if (s == null) return;
        toC = s.getCharacteristic(TO); fromC = s.getCharacteristic(FROM);
        BluetoothGattCharacteristic num = s.getCharacteristic(NUM);
        if (num != null) {
            g.setCharacteristicNotification(num, true);
            BluetoothGattDescriptor d = num.getDescriptor(MeshEngine.CCCD);
            if (d != null) {
                busy = true;
                boolean ok;
                if (Build.VERSION.SDK_INT >= 33) ok = g.writeDescriptor(d, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE) == 0;
                else { d.setValue(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE); ok = g.writeDescriptor(d); }
                if (!ok) busy = false;
            }
        }
        // want_config_id (ToRadio field 3)
        ByteArrayOutputStream w = new ByteArrayOutputStream();
        w.write(0x18); varint(w, 1 + rnd.nextInt(0x7ffffffe));
        state = "linking";
        writes.add(w.toByteArray());
        pump();
    }

    private void read(byte[] v) {
        busy = false;
        if (v == null) {
            // a failed read (often the first one, while the phone and radio pair): not "empty", try again shortly
            draining = false;
            if (++fails <= 20) mesh.main.postDelayed(this::drain, 1500); else fails = 0;
            pump();
            return;
        }
        fails = 0;
        if (v.length == 0) {
            draining = false;
            if (!linked()) {
                state = "linked";
                mesh.gps(true);
                MeshService.refresh(mesh.ctx);
                mesh.say("status", mesh.status());
            }
            mesh.say("frames", null);
            if (again) { again = false; drain(); }
            pump();
            return;
        }
        frames.add(v);
        while (frames.size() > 400) frames.remove(0);
        if (myNode == 0) { long n = myNodeNum(v); if (n > 0) myNode = n; }
        pump();
    }

    // FromRadio.my_info (3) . my_node_num (1)
    static long myNodeNum(byte[] b) {
        int[] at = { 0 };
        while (at[0] < b.length) {
            long tag = varint(b, at);
            if (tag < 0) return 0;
            int field = (int) (tag >>> 3), wire = (int) (tag & 7);
            if (wire == 2) {
                long len = varint(b, at);
                if (len < 0 || at[0] + len > b.length) return 0;
                int end = at[0] + (int) len;
                if (field == 3) {
                    while (at[0] < end) {
                        long t2 = varint(b, at);
                        if (t2 == 0x08) return varint(b, at) & 0xffffffffL;
                        if (t2 < 0 || (t2 & 7) != 0 || varint(b, at) < 0) return 0;
                    }
                    return 0;
                }
                at[0] = end;
            } else if (wire == 0) { if (varint(b, at) < 0) return 0; }
            else if (wire == 5) at[0] += 4;
            else if (wire == 1) at[0] += 8;
            else return 0;
        }
        return 0;
    }

    static long varint(byte[] b, int[] at) {
        long v = 0; int s = 0;
        while (at[0] < b.length && s < 64) {
            int x = b[at[0]++] & 0xff;
            v |= (long) (x & 0x7f) << s;
            if ((x & 0x80) == 0) return v;
            s += 7;
        }
        return -1;
    }

    static void varint(ByteArrayOutputStream o, long v) {
        while ((v & ~0x7fL) != 0) { o.write((int) ((v & 0x7f) | 0x80)); v >>>= 7; }
        o.write((int) v);
    }

    static void le32(ByteArrayOutputStream o, int v) {
        o.write(v & 0xff); o.write((v >>> 8) & 0xff); o.write((v >>> 16) & 0xff); o.write((v >>> 24) & 0xff);
    }
}
