import Capacitor
import Foundation

// Ride together with no signal (nearby.js on the website). Two ways, both over Bluetooth, both opt-in:
// - Phone to phone (Mesh.swift): Trail Finder phones in the same group swap where they are, a few hundred metres apart,
//   and pass on the others they heard (up to 3 hops), so a line of riders carries everyone along. Positions are
//   encrypted with a key made from the group code; phones outside the group see only noise.
// - Meshtastic radios (Radio.swift): the app links to the rider's own radio, hands it the phone's position, and
//   passes every packet the radio hears to the page, which reads the positions (nearby.js). The page does the
//   reading so new radio features need no new app build.
// Everything keeps going with the phone locked (UIBackgroundModes location, bluetooth-central, bluetooth-peripheral).
//
// Calls (all resolve; none needs the network):
//   status()                         -> { bt, on, phones, radio, radioName, radioId }
//   start({ grp, id, name, saver })  share with this group (the live location group code) as this rider
//                                    (saver: positions every 30 s and a coarser GPS, to save battery)
//   stop()                           stop sharing (the radio link stays, it is the rider's own)
//   riders()                         -> { list: [{ id, name, lat, lon, at (ms), hops }] } heard from other phones
//   invite({ open, name, grp })      the leader's phone lets nearby phones join for 3 minutes (alex 2026-12-07)
//   look({ on })                     look for leaders nearby: "invites" events { list: [{ peer, name }] }
//   join({ peer })                   -> { grp, name } the group of the leader tapped
//   radios()                         -> { list: [{ id, name, rssi }] } Meshtastic radios nearby (6 s look)
//   radio({ id })                    link this radio (kept for next time); id "" forgets it
//   frames()                         -> { list: [base64 FromRadio...], me } packets the radio heard since last time
//   meet({ lat, lon })               a meeting spot shared with the group for an hour; no lat: take it back
//   saver({ on })                    battery saver on or off while sharing
//   send({ b64 })                    -> { sent } raw ToRadio bytes to the radio (a message or a waypoint, made by the page)
// Events: "riders", "status", "invites", "frames" (a nudge: call frames()).
@objc(TrailMeshPlugin)
public class TrailMeshPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TrailMeshPlugin"
    public let jsName = "TrailMesh"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "riders", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "invite", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "look", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "join", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "radios", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "radio", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "frames", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "meet", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saver", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "send", returnType: CAPPluginReturnPromise)
    ]

    private var mesh: Mesh { Mesh.shared }

    override public func load() {
        DispatchQueue.main.async {
            self.mesh.emit = { [weak self] name, data in self?.notifyListeners(name, data: data) }
            self.mesh.wake()
        }
    }

    @objc func status(_ call: CAPPluginCall) {
        DispatchQueue.main.async { call.resolve(self.mesh.status()) }
    }

    @objc func start(_ call: CAPPluginCall) {
        let grp = call.getString("grp") ?? "", id = call.getString("id") ?? "", name = call.getString("name") ?? ""
        let saver = call.getBool("saver") ?? false
        guard !grp.isEmpty, !id.isEmpty else { call.reject("Missing group", "ARGS"); return }
        DispatchQueue.main.async {
            self.mesh.start(grp: grp, id: id, name: name, saver: saver)
            call.resolve(self.mesh.status())
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.mesh.stop()
            call.resolve(self.mesh.status())
        }
    }

    @objc func riders(_ call: CAPPluginCall) {
        DispatchQueue.main.async { call.resolve(["list": self.mesh.riderList()]) }
    }

    @objc func invite(_ call: CAPPluginCall) {
        let open = call.getBool("open") ?? false, name = call.getString("name") ?? "", grp = call.getString("grp") ?? ""
        DispatchQueue.main.async {
            self.mesh.invite(open: open && !grp.isEmpty, name: name, grp: grp)
            call.resolve(["open": open])
        }
    }

    @objc func look(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            self.mesh.look(on)
            call.resolve(["on": on])
        }
    }

    @objc func join(_ call: CAPPluginCall) {
        let peer = call.getString("peer") ?? ""
        DispatchQueue.main.async {
            self.mesh.join(peer: peer) { grp, name in
                if let grp = grp { call.resolve(["grp": grp, "name": name ?? ""]) }
                else { call.reject("Couldn't reach that phone", "GONE") }
            }
        }
    }

    @objc func radios(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.mesh.findRadios { list in call.resolve(["list": list]) }
        }
    }

    @objc func radio(_ call: CAPPluginCall) {
        let id = call.getString("id") ?? ""
        DispatchQueue.main.async {
            self.mesh.useRadio(id)
            call.resolve(self.mesh.status())
        }
    }

    @objc func frames(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let (list, me) = self.mesh.takeFrames()
            call.resolve(["list": list, "me": me])
        }
    }

    @objc func meet(_ call: CAPPluginCall) {
        let lat = call.getDouble("lat") ?? Double.nan, lon = call.getDouble("lon") ?? Double.nan
        DispatchQueue.main.async {
            self.mesh.meet(lat: lat, lon: lon)
            call.resolve(["meet": !lat.isNaN])
        }
    }

    @objc func saver(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            self.mesh.setSaver(on)
            call.resolve(["on": on])
        }
    }

    @objc func send(_ call: CAPPluginCall) {
        let d = Data(base64Encoded: call.getString("b64") ?? "") ?? Data()
        DispatchQueue.main.async { call.resolve(["sent": self.mesh.radio.send(d)]) }
    }
}
