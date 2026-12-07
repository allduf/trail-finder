package com.allduf.trailmesh;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Base64;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import org.json.JSONObject;

// The same calls as the iPhone's TrailMesh (ios-app/plugins/TrailMesh TrailMeshPlugin.swift, where they are listed),
// so nearby.js works unchanged: status, start, stop, riders, invite, look, join, radios, radio, frames, meet, saver, send,
// and the "riders" / "status" / "invites" / "frames" events. Bluetooth permission is asked the first time it is needed.
@CapacitorPlugin(
    name = "TrailMesh",
    permissions = {
        @Permission(alias = "bluetooth", strings = { "android.permission.BLUETOOTH_SCAN", "android.permission.BLUETOOTH_CONNECT", "android.permission.BLUETOOTH_ADVERTISE" }),
        @Permission(alias = "location", strings = { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION })
    }
)
public class TrailMeshPlugin extends Plugin {
    private MeshEngine mesh;

    @Override
    public void load() {
        mesh = MeshEngine.get(getContext());
        mesh.emit = (name, data) -> {
            try { notifyListeners(name, JSObject.fromJSONObject(data)); } catch (Exception ignored) {}
        };
        if (allowed() && mesh.radio.savedId() != null) mesh.radio.reconnect();
    }

    // Android 12+ asks for "Nearby devices"; older Android needs location to use Bluetooth
    private String need() { return Build.VERSION.SDK_INT >= 31 ? "bluetooth" : "location"; }

    private boolean allowed() {
        if (Build.VERSION.SDK_INT >= 31) {
            return has("android.permission.BLUETOOTH_SCAN") && has("android.permission.BLUETOOTH_CONNECT") && has("android.permission.BLUETOOTH_ADVERTISE");
        }
        return has(Manifest.permission.ACCESS_FINE_LOCATION);
    }

    private boolean has(String p) { return ContextCompat.checkSelfPermission(getContext(), p) == PackageManager.PERMISSION_GRANTED; }

    // Runs the call once Bluetooth is allowed (asks first if needed), or answers it with bt "denied"
    private void withBt(PluginCall call, Runnable go) {
        if (allowed()) { mesh.main.post(go); return; }
        pending = go;
        requestPermissionForAlias(need(), call, "btAnswered");
    }

    private Runnable pending;

    @PermissionCallback
    private void btAnswered(PluginCall call) {
        Runnable go = pending;
        pending = null;
        if (!allowed()) {
            JSObject o = JSObject.fromJSONObject(mesh.status());
            o.put("bt", "denied");
            call.resolve(o);
            return;
        }
        // Location too, for this phone's own position (the page usually asked already)
        if (Build.VERSION.SDK_INT >= 31 && !has(Manifest.permission.ACCESS_FINE_LOCATION) && getPermissionState("location") != PermissionState.DENIED) {
            pending = go;
            requestPermissionForAlias("location", call, "locAnswered");
            return;
        }
        if (go != null) mesh.main.post(go);
    }

    @PermissionCallback
    private void locAnswered(PluginCall call) {
        Runnable go = pending;
        pending = null;
        if (go != null) mesh.main.post(go);
    }

    private static JSObject js(JSONObject o) {
        try { return JSObject.fromJSONObject(o); } catch (Exception e) { return new JSObject(); }
    }

    private JSObject status() {
        JSObject o = js(mesh.status());
        if (!allowed()) o.put("bt", getPermissionState(need()) == PermissionState.DENIED ? "denied" : "ask");
        return o;
    }

    @PluginMethod
    public void status(PluginCall call) { mesh.main.post(() -> call.resolve(status())); }

    @PluginMethod
    public void start(PluginCall call) {
        String grp = call.getString("grp", ""), id = call.getString("id", ""), name = call.getString("name", "");
        boolean saver = Boolean.TRUE.equals(call.getBoolean("saver", false));
        if (grp.isEmpty() || id.isEmpty()) { call.reject("Missing group", "ARGS"); return; }
        withBt(call, () -> {
            if (!mesh.btOn()) { call.resolve(status()); return; }
            mesh.start(grp, id, name, saver);
            call.resolve(status());
        });
    }

    @PluginMethod
    public void stop(PluginCall call) { mesh.main.post(() -> { mesh.stop(); call.resolve(status()); }); }

    @PluginMethod
    public void riders(PluginCall call) {
        mesh.main.post(() -> {
            JSObject o = new JSObject();
            o.put("list", mesh.riderList());
            call.resolve(o);
        });
    }

    @PluginMethod
    public void invite(PluginCall call) {
        boolean open = Boolean.TRUE.equals(call.getBoolean("open", false));
        String name = call.getString("name", ""), grp = call.getString("grp", "");
        withBt(call, () -> {
            mesh.invite(open && !grp.isEmpty(), name, grp);
            JSObject o = new JSObject();
            o.put("open", open);
            call.resolve(o);
        });
    }

    @PluginMethod
    public void look(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        if (!on) { mesh.main.post(() -> { mesh.look(false); call.resolve(); }); return; }
        withBt(call, () -> {
            mesh.look(true);
            JSObject o = new JSObject();
            o.put("on", true);
            call.resolve(o);
        });
    }

    @PluginMethod
    public void join(PluginCall call) {
        String peer = call.getString("peer", "");
        mesh.main.post(() -> mesh.join(peer, (grp, name) -> {
            if (grp == null) { call.reject("Couldn't reach that phone", "GONE"); return; }
            JSObject o = new JSObject();
            o.put("grp", grp);
            o.put("name", name == null ? "" : name);
            call.resolve(o);
        }));
    }

    @PluginMethod
    public void radios(PluginCall call) {
        withBt(call, () -> mesh.radio.find((list) -> {
            JSObject o = new JSObject();
            o.put("list", list);
            call.resolve(o);
        }));
    }

    @PluginMethod
    public void radio(PluginCall call) {
        String id = call.getString("id", "");
        withBt(call, () -> { mesh.radio.use(id); call.resolve(status()); });
    }

    @PluginMethod
    public void frames(PluginCall call) { mesh.main.post(() -> call.resolve(js(mesh.radio.take()))); }

    @PluginMethod
    public void meet(PluginCall call) {
        Double lat = call.getDouble("lat"), lon = call.getDouble("lon");
        mesh.main.post(() -> {
            mesh.meet(lat == null ? Double.NaN : lat, lon == null ? Double.NaN : lon);
            JSObject o = new JSObject();
            o.put("meet", lat != null);
            call.resolve(o);
        });
    }

    @PluginMethod
    public void saver(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        mesh.main.post(() -> { mesh.setSaver(on); JSObject o = new JSObject(); o.put("on", on); call.resolve(o); });
    }

    @PluginMethod
    public void send(PluginCall call) {
        byte[] d;
        try { d = Base64.decode(call.getString("b64", ""), Base64.DEFAULT); } catch (Exception e) { d = new byte[0]; }
        byte[] bytes = d;
        mesh.main.post(() -> { JSObject o = new JSObject(); o.put("sent", mesh.radio.send(bytes)); call.resolve(o); });
    }
}
