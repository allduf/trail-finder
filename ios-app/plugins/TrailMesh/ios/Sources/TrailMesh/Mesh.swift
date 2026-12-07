import CoreBluetooth
import CoreLocation
import CryptoKit
import Foundation
import UIKit

// Phone to phone over Bluetooth (see TrailMeshPlugin.swift). The same wire format as the Android app
// (android-app/plugins/TrailMesh MeshEngine.java), so iPhones and Android phones ride together:
//   Service 7F3B0001-…: POS (read: this phone's riders, encrypted), TICK (notify: one byte that changes when POS does),
//   INV (read: while the leader's invite is open, {"n": name, "g": group code}; else empty).
//   POS = "TF" 0x01 gid[4] nonce[12] ciphertext tag[16]   (AES-GCM, key = SHA-256("tf-nearby-key:" + group))
//         gid = first 4 bytes of SHA-256("tf-nearby-gid:" + group), so phones skip other groups without decrypting.
//   plaintext = count, then per rider: idLen id nameLen name lat(i32 1e-7) lon(i32) at(u32 s) hops batt(255 none) flags
//               [flags & 1: meetLat(i32) meetLon(i32) meetAt(u32)]   (all big-endian)
// Every phone is both sides at once: it serves its own riders and reads the phones it finds, staying connected so a
// phone that rides out of range is read again as soon as it comes back (iOS keeps the connection request waiting).
final class Mesh: NSObject, CBPeripheralManagerDelegate, CBCentralManagerDelegate, CBPeripheralDelegate, CLLocationManagerDelegate {
    static let shared = Mesh()

    static let SERVICE = CBUUID(string: "7F3B0001-5A1E-4C2B-9E7A-54524C464E44")
    static let POS = CBUUID(string: "7F3B0002-5A1E-4C2B-9E7A-54524C464E44")
    static let TICK = CBUUID(string: "7F3B0003-5A1E-4C2B-9E7A-54524C464E44")
    static let INV = CBUUID(string: "7F3B0004-5A1E-4C2B-9E7A-54524C464E44")
    static let MAX_HOPS = 3
    static let KEEP_S: Double = 3 * 3600        // riders heard more than 3 h ago are dropped
    static let MAX_PEERS = 12

    struct Rider {
        var id: String, name: String, lat: Double, lon: Double, at: Double, hops: Int, batt: Int
        var meet: (lat: Double, lon: Double, at: Double)?
    }

    var emit: ((String, [String: Any]) -> Void)?

    // what this phone shares
    private var grp = "", myId = "", myName = ""
    private var key: SymmetricKey?
    private var gid = Data()
    private var sharing = false
    private var saver = false
    private var myFix: CLLocation?
    private var myMeet: (lat: Double, lon: Double, at: Double)?
    private var riders: [String: Rider] = [:]     // heard from other phones, by rider id
    private var posData = Data(), invData = Data(), tickN: UInt8 = 0
    private var lastBuilt: Double = 0
    private var inviteUntil: Double = 0

    private var pm: CBPeripheralManager?
    private var cm: CBCentralManager?
    private var loc: CLLocationManager?
    private var posC: CBMutableCharacteristic?, tickC: CBMutableCharacteristic?, invC: CBMutableCharacteristic?
    private var serviceAdded = false
    private var peers: [UUID: CBPeripheral] = [:]
    private var peerSeen: [UUID: Double] = [:]
    private var peerInvite: [UUID: String] = [:]
    private var invitePeers: [UUID: CBPeripheral] = [:]   // leaders seen while looking, kept for join()
    private var peerOk = Set<UUID>()                      // phones whose positions opened with this group's key
    private var ignored: [UUID: Double] = [:]             // other groups' phones, left alone for 10 minutes
    private var torn: [UUID: Int] = [:]                   // reads that failed while the packet changed, in a row
    private var servedPos: [UUID: Data] = [:]             // the packet each reader started on (long reads come in parts)
    private var lastScan: Double = 0
    private var looking = false
    private var joinWait: [UUID: (String?, String?) -> Void] = [:]
    private var sweepT: Timer?
    private var lookT: Timer?
    let radio = Radio()

    // ---------- from the page ----------
    func wake() {
        radio.mesh = self
        // A linked radio comes back by itself when the app opens
        if radio.savedId != nil { central() }
    }

    func status() -> [String: Any] {
        var bt = "unknown"
        switch CBManager.authorization {
        case .denied, .restricted: bt = "denied"
        case .notDetermined: bt = "ask"
        default:
            if let c = cm {
                bt = c.state == .poweredOn ? "on" : c.state == .poweredOff ? "off" : c.state == .unsupported ? "unsupported" : c.state == .unauthorized ? "denied" : "unknown"
            } else { bt = "ok" }
        }
        let now = Date().timeIntervalSince1970
        let near = peerOk.filter { now - (peerSeen[$0] ?? 0) < 180 }.count
        return ["bt": bt, "on": sharing, "phones": near, "radio": radio.state, "radioName": radio.name, "radioId": radio.savedId?.uuidString ?? "",
                "invite": inviteUntil > now, "fix": myFix.map { now - $0.timestamp.timeIntervalSince1970 } ?? -1]
    }

    func start(grp g: String, id: String, name: String, saver s: Bool = false) {
        if g != grp { riders = [:]; ignored = [:] }
        grp = g; myId = String(decoding: Mesh.cut(id, 16), as: UTF8.self); myName = String(name.prefix(24)); saver = s
        key = SymmetricKey(data: SHA256.hash(data: Data(("tf-nearby-key:" + g).utf8)))
        gid = Data(SHA256.hash(data: Data(("tf-nearby-gid:" + g).utf8)).prefix(4))
        sharing = true
        UIDevice.current.isBatteryMonitoringEnabled = true
        gps(true)
        peripheral()
        central()
        rebuild(force: true)
        // links made before sharing (the leader a joiner just tapped): follow them now
        for p in peers.values where p.state == .connected { p.discoverServices([Mesh.SERVICE]) }
        if sweepT == nil {
            sweepT = Timer.scheduledTimer(withTimeInterval: 15, repeats: true) { [weak self] _ in self?.sweep() }
        }
        emit?("status", status())
    }

    func setSaver(_ on: Bool) { saver = on; tuneGps() }

    func meet(lat: Double, lon: Double) {
        // taken back: 0, 0 with the time, so the others drop theirs too
        let now = Date().timeIntervalSince1970
        if lat.isNaN || lon.isNaN || abs(lat) > 90 || abs(lon) > 180 { myMeet = (lat: 0, lon: 0, at: now) }
        else { myMeet = (lat: lat, lon: lon, at: now) }
        rebuild(force: true)
    }

    func stop() {
        sharing = false
        myMeet = nil
        inviteUntil = 0
        gps(radio.savedId != nil && radio.state == "linked")
        posData = Data(); invData = Data()
        pm?.stopAdvertising()
        for p in peers.values { cm?.cancelPeripheralConnection(p) }
        peers = [:]; peerSeen = [:]; peerInvite = [:]; invitePeers = [:]; peerOk = []; ignored = [:]
        if !looking && !radio.finding { cm?.stopScan() }
        sweepT?.invalidate(); sweepT = nil
        emit?("status", status())
    }

    func riderList() -> [[String: Any]] {
        riders.values.map { r in
            var o: [String: Any] = ["id": r.id, "name": r.name, "lat": r.lat, "lon": r.lon, "at": r.at * 1000, "hops": r.hops]
            if r.batt <= 100 { o["batt"] = r.batt }
            if let m = r.meet { o["meet"] = m.lat == 0 && m.lon == 0 ? ["clear": true, "at": m.at * 1000] : ["lat": m.lat, "lon": m.lon, "at": m.at * 1000] }
            return o
        }
    }

    func invite(open: Bool, name: String, grp g: String) {
        inviteUntil = open ? Date().timeIntervalSince1970 + 180 : 0
        let o: [String: Any] = ["n": String(name.prefix(24)), "g": g]
        invData = open ? ((try? JSONSerialization.data(withJSONObject: o)) ?? Data()) : Data()
        peripheral()
        advertise()
        emit?("status", status())
    }

    func look(_ on: Bool) {
        looking = on
        // phones found while looking: a pending link to one out of reach would stay open for good, so cancel it (R2)
        for (u, p) in invitePeers where peers[u] == nil && joinWait[u] == nil { cm?.cancelPeripheralConnection(p) }
        if on { peerInvite = [:]; invitePeers = [:]; ignored = [:]; central(); cm?.stopScan(); scan() } else if !sharing && !radio.finding { cm?.stopScan() }
        // while looking, read the phones already found again every 5 s (a leader may open or close its invite after
        // the first read); runs whether or not this phone shares (Fable second pass N1)
        lookT?.invalidate(); lookT = nil
        if on {
            lookT = Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { [weak self] _ in
                guard let self = self, self.looking else { return }
                for p in self.invitePeers.values where p.state == .disconnected { p.delegate = self; self.cm?.connect(p) }
            }
        }
    }

    func join(peer: String, done: @escaping (String?, String?) -> Void) {
        guard let u = UUID(uuidString: peer), let p = peers[u] ?? invitePeers[u] else { done(nil, nil); return }
        joinWait[u] = done
        p.delegate = self
        peers[u] = p
        if p.state == .connected, let c = p.services?.first(where: { $0.uuid == Mesh.SERVICE })?.characteristics?.first(where: { $0.uuid == Mesh.INV }) {
            p.readValue(for: c)
        } else { cm?.connect(p) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 12) { [weak self] in
            if let w = self?.joinWait.removeValue(forKey: u) { w(nil, nil) }
        }
    }

    func findRadios(_ done: @escaping ([[String: Any]]) -> Void) { central(); radio.find(cm, done) }
    func useRadio(_ id: String) { central(); radio.use(id, cm) ; if id.isEmpty && !sharing { gps(false) } }
    func takeFrames() -> ([String], Int) { radio.take() }

    // the phone's own position, for the radio
    var lastFix: CLLocation? { myFix }
    func radioLinked() { if loc == nil || !(sharing) { gps(true) } }

    // ---------- GPS ----------
    private func gps(_ on: Bool) {
        if on {
            if loc == nil {
                let m = CLLocationManager()
                m.delegate = self
                m.activityType = .otherNavigation
                m.pausesLocationUpdatesAutomatically = false
                loc = m
            }
            guard let m = loc else { return }
            tuneGps()
            if m.authorizationStatus == .notDetermined { m.requestWhenInUseAuthorization() }
            m.allowsBackgroundLocationUpdates = true
            m.showsBackgroundLocationIndicator = true
            m.startUpdatingLocation()
        } else if let m = loc {
            m.stopUpdatingLocation()
            m.allowsBackgroundLocationUpdates = false
        }
    }

    private func tuneGps() {
        guard let m = loc else { return }
        m.desiredAccuracy = saver ? kCLLocationAccuracyHundredMeters : kCLLocationAccuracyNearestTenMeters
        m.distanceFilter = kCLDistanceFilterNone   // a rider standing still keeps a fresh fix time (no red "No contact")
    }

    func locationManager(_ m: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let l = locations.last(where: { $0.horizontalAccuracy >= 0 && $0.horizontalAccuracy < 200 }) else { return }
        myFix = l
        rebuild(force: false)
        radio.fix(l)
    }

    func locationManagerDidChangeAuthorization(_ m: CLLocationManager) {
        if m.authorizationStatus == .authorizedWhenInUse || m.authorizationStatus == .authorizedAlways { m.startUpdatingLocation() }
    }

    // ---------- this phone's riders, served to the others ----------
    private func rebuild(force: Bool) {
        guard sharing, let key = key else { return }
        let now = Date().timeIntervalSince1970
        if !force && now - lastBuilt < (saver ? 30 : 10) { return }
        lastBuilt = now
        var list: [Rider] = []
        if let f = myFix {
            let lvl = UIDevice.current.batteryLevel
            list.append(Rider(id: myId, name: myName, lat: f.coordinate.latitude, lon: f.coordinate.longitude,
                              at: f.timestamp.timeIntervalSince1970, hops: 0, batt: lvl < 0 ? 255 : Int((lvl * 100).rounded()), meet: myMeet))
        }
        // pass on the freshest others (relay), so riders out of reach of each other still hear one another
        list += riders.values.filter { $0.hops < Mesh.MAX_HOPS && $0.id != myId && now - $0.at < Mesh.KEEP_S }
            .sorted { $0.at > $1.at }.prefix(8).map { var r = $0; r.hops += 1; return r }
        var plain = Data([0])
        var n = 0
        for r in list {
            var rec = Data()
            let idB = Mesh.cut(r.id, 16), nameB = Mesh.cut(r.name, 24)
            rec.append(UInt8(idB.count)); rec.append(idB)
            rec.append(UInt8(nameB.count)); rec.append(nameB)
            rec.append(Mesh.i32(Int32((r.lat * 1e7).rounded()))); rec.append(Mesh.i32(Int32((r.lon * 1e7).rounded())))
            rec.append(Mesh.u32(UInt32(max(0, r.at)))); rec.append(UInt8(r.hops)); rec.append(UInt8(min(255, max(0, r.batt))))
            if let m = r.meet, now - m.at < 3600 {
                rec.append(1)
                rec.append(Mesh.i32(Int32((m.lat * 1e7).rounded()))); rec.append(Mesh.i32(Int32((m.lon * 1e7).rounded())))
                rec.append(Mesh.u32(UInt32(m.at)))
            } else { rec.append(0) }
            if plain.count + rec.count > 460 { break }
            plain.append(rec)
            n += 1
        }
        plain[0] = UInt8(n)
        guard let sealed = try? AES.GCM.seal(plain, using: key), let combined = sealed.combined else { return }
        var env = Data([0x54, 0x46, 0x01]); env.append(gid); env.append(combined)
        posData = env
        tickN &+= 1
        if let pm = pm, let t = tickC { _ = pm.updateValue(Data([tickN]), for: t, onSubscribedCentrals: nil) }
    }

    private func heard(_ env: Data, from u: UUID) {
        guard let key = key, env.count > 7 + 12 + 16 else { return }
        let b = [UInt8](env)
        let ours = b[0] == 0x54 && b[1] == 0x46 && b[2] == 0x01 && Data(b[3..<7]) == gid
        if ours, (try? AES.GCM.open(AES.GCM.SealedBox(combined: Data(b[7...])), using: key)) == nil {
            // our group, but a read torn by an update between parts: read again later, never ignore
            torn[u, default: 0] += 1
            if torn[u, default: 0] <= 3, let p = peers[u], let c = p.services?.first(where: { $0.uuid == Mesh.SERVICE })?.characteristics?.first(where: { $0.uuid == Mesh.POS }) {
                DispatchQueue.main.asyncAfter(deadline: .now() + 1) { p.readValue(for: c) }
            }
            return
        }
        torn[u] = nil
        guard ours, let box = try? AES.GCM.SealedBox(combined: Data(b[7...])), let plain = try? AES.GCM.open(box, using: key) else {
            // another group's phone: let go of it for 10 minutes, so it takes no link slot
            ignored[u] = Date().timeIntervalSince1970
            if let p = peers.removeValue(forKey: u) { cm?.cancelPeripheralConnection(p) }
            peerSeen[u] = nil; peerOk.remove(u)
            return
        }
        peerSeen[u] = Date().timeIntervalSince1970
        peerOk.insert(u)
        let p = [UInt8](plain)
        guard !p.isEmpty else { return }
        var i = 1, changed = false
        let now = Date().timeIntervalSince1970
        for _ in 0..<Int(p[0]) {
            guard i < p.count else { break }
            let idL = Int(p[i]); i += 1
            guard i + idL < p.count else { break }
            let id = String(decoding: p[i..<i + idL], as: UTF8.self); i += idL
            let nL = Int(p[i]); i += 1
            guard i + nL + 15 <= p.count else { break }
            let name = String(decoding: p[i..<i + nL], as: UTF8.self); i += nL
            let lat = Double(Mesh.ri32(p, i)) / 1e7, lon = Double(Mesh.ri32(p, i + 4)) / 1e7, at = Double(Mesh.ru32(p, i + 8))
            let hops = Int(p[i + 12]), batt = Int(p[i + 13]), flags = p[i + 14]; i += 15
            var meet: (lat: Double, lon: Double, at: Double)?
            if flags & 1 == 1 {
                guard i + 12 <= p.count else { break }
                meet = (lat: Double(Mesh.ri32(p, i)) / 1e7, lon: Double(Mesh.ri32(p, i + 4)) / 1e7, at: Double(Mesh.ru32(p, i + 8)))
                i += 12
            }
            guard id != myId, abs(lat) <= 90, abs(lon) <= 180, at < now + 600 else { continue }
            if let old = riders[id], old.at >= at && (old.meet?.at ?? 0) >= (meet?.at ?? 0) { continue }
            riders[id] = Rider(id: id, name: name, lat: lat, lon: lon, at: at, hops: hops, batt: batt, meet: meet ?? riders[id]?.meet)
            changed = true
        }
        if changed {
            emit?("riders", ["list": riderList()])
            rebuild(force: false)
        }
    }

    private func sweep() {
        let now = Date().timeIntervalSince1970
        riders = riders.filter { now - $0.value.at < Mesh.KEEP_S }
        ignored = ignored.filter { now - $0.value < 600 }
        if inviteUntil > 0 && now > inviteUntil { invite(open: false, name: "", grp: "") }
        // Group phones stay waiting to link again (iOS completes it by itself, also locked). Phones never heard from
        // after 10 min go; when every slot is taken, the longest-silent one goes too.
        for (u, p) in peers where !peerOk.contains(u) && now - (peerSeen[u] ?? now) > 600 {
            cm?.cancelPeripheralConnection(p); peers[u] = nil; peerSeen[u] = nil
        }
        // the scan reports each phone once: start it again now and then, so phones that come back are found
        if now - lastScan > 240 { lastScan = now; cm?.stopScan(); scan() }
        rebuild(force: false)
        emit?("status", status())
    }

    // ---------- serving (peripheral) ----------
    private func peripheral() {
        if pm == nil { pm = CBPeripheralManager(delegate: self, queue: nil) } else { advertise() }
    }

    func peripheralManagerDidUpdateState(_ p: CBPeripheralManager) {
        if p.state == .poweredOn && !serviceAdded {
            let pos = CBMutableCharacteristic(type: Mesh.POS, properties: [.read], value: nil, permissions: [.readable])
            let tick = CBMutableCharacteristic(type: Mesh.TICK, properties: [.read, .notify], value: nil, permissions: [.readable])
            let inv = CBMutableCharacteristic(type: Mesh.INV, properties: [.read], value: nil, permissions: [.readable])
            let s = CBMutableService(type: Mesh.SERVICE, primary: true)
            s.characteristics = [pos, tick, inv]
            posC = pos; tickC = tick; invC = inv
            serviceAdded = true
            p.add(s)
        } else if p.state != .poweredOn {
            serviceAdded = false
        }
        emit?("status", status())
    }

    func peripheralManager(_ p: CBPeripheralManager, didAdd service: CBService, error: Error?) { advertise() }

    private func advertise() {
        guard let p = pm, p.state == .poweredOn, serviceAdded else { return }
        p.stopAdvertising()
        if sharing || inviteUntil > Date().timeIntervalSince1970 {
            p.startAdvertising([CBAdvertisementDataServiceUUIDsKey: [Mesh.SERVICE]])
        }
    }

    func peripheralManager(_ p: CBPeripheralManager, didReceiveRead request: CBATTRequest) {
        let u = request.characteristic.uuid
        var data = u == Mesh.POS ? posData : u == Mesh.INV ? invData : Data([tickN])
        if u == Mesh.POS {
            if request.offset == 0 { servedPos[request.central.identifier] = posData } else if let snap = servedPos[request.central.identifier] { data = snap }
        }
        if request.offset > data.count { p.respond(to: request, withResult: .invalidOffset); return }
        request.value = data.subdata(in: request.offset..<data.count)
        p.respond(to: request, withResult: .success)
    }

    // A phone that reads us is likely in the group: read it back over the same link (a locked iPhone's adverts are hard to find)
    func peripheralManager(_ p: CBPeripheralManager, central: CBCentral, didSubscribeTo characteristic: CBCharacteristic) {
        guard sharing, peers[central.identifier] == nil, let c = cm, c.state == .poweredOn,
              let back = c.retrievePeripherals(withIdentifiers: [central.identifier]).first else { return }
        add(back)
    }

    func peripheralManagerIsReady(toUpdateSubscribers p: CBPeripheralManager) {
        if let t = tickC { _ = p.updateValue(Data([tickN]), for: t, onSubscribedCentrals: nil) }
    }

    // ---------- reading the others (central) ----------
    private func central() {
        if cm == nil { cm = CBCentralManager(delegate: self, queue: nil) } else { scan() }
    }

    func scan() {
        guard let c = cm, c.state == .poweredOn else { return }
        var ids: [CBUUID] = []
        if sharing || looking { ids.append(Mesh.SERVICE) }
        if radio.finding { ids.append(Radio.SERVICE) }
        if ids.isEmpty { c.stopScan(); return }
        c.scanForPeripherals(withServices: ids, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
    }

    func centralManagerDidUpdateState(_ c: CBCentralManager) {
        if c.state == .poweredOn {
            scan()
            radio.reconnect(c)
        }
        emit?("status", status())
    }

    private func add(_ p: CBPeripheral) {
        let now = Date().timeIntervalSince1970
        guard peers[p.identifier] == nil, p.identifier != radio.peripheral?.identifier,
              now - (ignored[p.identifier] ?? 0) > 600 else { return }
        // every slot taken: make room only by dropping a phone silent for over 3 min, never an active one (N3)
        if peers.count >= Mesh.MAX_PEERS {
            guard let e = peers.min(by: { (peerSeen[$0.key] ?? 0) < (peerSeen[$1.key] ?? 0) }),
                  now - (peerSeen[e.key] ?? 0) > 180 else { return }
            cm?.cancelPeripheralConnection(e.value); peers[e.key] = nil; peerSeen[e.key] = nil; peerOk.remove(e.key)
        }
        peers[p.identifier] = p
        peerSeen[p.identifier] = Date().timeIntervalSince1970
        p.delegate = self
        cm?.connect(p)
    }

    func centralManager(_ c: CBCentralManager, didDiscover p: CBPeripheral, advertisementData: [String: Any], rssi: NSNumber) {
        let ids = (advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID] ?? []) + (advertisementData[CBAdvertisementDataOverflowServiceUUIDsKey] as? [CBUUID] ?? [])
        if ids.contains(Radio.SERVICE) { radio.found(p, advertisementData[CBAdvertisementDataLocalNameKey] as? String ?? p.name, rssi.intValue); return }
        if sharing || looking { add(p) }
    }

    func centralManager(_ c: CBCentralManager, didConnect p: CBPeripheral) {
        if p.identifier == radio.peripheral?.identifier { radio.connected(p); return }
        peerSeen[p.identifier] = Date().timeIntervalSince1970
        p.discoverServices([Mesh.SERVICE])
    }

    func centralManager(_ c: CBCentralManager, didFailToConnect p: CBPeripheral, error: Error?) {
        if p.identifier == radio.peripheral?.identifier { radio.dropped(c); return }
        peers[p.identifier] = nil
    }

    func centralManager(_ c: CBCentralManager, didDisconnectPeripheral p: CBPeripheral, error: Error?) {
        if p.identifier == radio.peripheral?.identifier { radio.dropped(c); return }
        guard peers[p.identifier] != nil else { return }
        if sharing { c.connect(p) } else { peers[p.identifier] = nil }   // waits, and reconnects when back in range
        emit?("status", status())
    }

    func peripheral(_ p: CBPeripheral, didDiscoverServices error: Error?) {
        if p.identifier == radio.peripheral?.identifier { radio.services(p); return }
        guard let s = p.services?.first(where: { $0.uuid == Mesh.SERVICE }) else { cm?.cancelPeripheralConnection(p); peers[p.identifier] = nil; return }
        p.discoverCharacteristics([Mesh.POS, Mesh.TICK, Mesh.INV], for: s)
    }

    func peripheral(_ p: CBPeripheral, didDiscoverCharacteristicsFor s: CBService, error: Error?) {
        if p.identifier == radio.peripheral?.identifier { radio.characteristics(p, s); return }
        for c in s.characteristics ?? [] {
            if c.uuid == Mesh.TICK && sharing { p.setNotifyValue(true, for: c) }
            if c.uuid == Mesh.POS && sharing { p.readValue(for: c) }
            if c.uuid == Mesh.INV && (looking || joinWait[p.identifier] != nil) { p.readValue(for: c) }
        }
    }

    func peripheral(_ p: CBPeripheral, didUpdateValueFor c: CBCharacteristic, error: Error?) {
        if p.identifier == radio.peripheral?.identifier { radio.value(p, c, error); return }
        guard error == nil else { return }
        let v = c.value ?? Data()
        if c.uuid == Mesh.TICK {
            peerSeen[p.identifier] = Date().timeIntervalSince1970
            if let pos = c.service?.characteristics?.first(where: { $0.uuid == Mesh.POS }) { p.readValue(for: pos) }
        } else if c.uuid == Mesh.POS {
            heard(v, from: p.identifier)
        } else if c.uuid == Mesh.INV {
            let o = (try? JSONSerialization.jsonObject(with: v)) as? [String: Any]
            let name = o?["n"] as? String, g = o?["g"] as? String
            if let w = joinWait.removeValue(forKey: p.identifier) { w(g, name); return }
            if looking {
                // an open invite adds the leader; a closed one (empty read) takes it off the list (N2)
                if let name = name, g != nil { peerInvite[p.identifier] = name } else { peerInvite[p.identifier] = nil }
                emit?("invites", ["list": peerInvite.map { ["peer": $0.key.uuidString, "name": $0.value] }])
            }
            if !sharing { invitePeers[p.identifier] = p; cm?.cancelPeripheralConnection(p); peers[p.identifier] = nil }
        }
    }

    func peripheral(_ p: CBPeripheral, didWriteValueFor c: CBCharacteristic, error: Error?) {
        if p.identifier == radio.peripheral?.identifier { radio.wrote(p, c, error) }
    }

    // ---------- bytes ----------
    static func cut(_ s: String, _ max: Int) -> Data {
        var d = Data()
        for ch in s { let b = Data(String(ch).utf8); if d.count + b.count > max { break }; d.append(b) }
        return d
    }
    static func i32(_ v: Int32) -> Data { withUnsafeBytes(of: v.bigEndian) { Data($0) } }
    static func u32(_ v: UInt32) -> Data { withUnsafeBytes(of: v.bigEndian) { Data($0) } }
    static func ru32(_ b: [UInt8], _ i: Int) -> UInt32 { UInt32(b[i]) << 24 | UInt32(b[i + 1]) << 16 | UInt32(b[i + 2]) << 8 | UInt32(b[i + 3]) }
    static func ri32(_ b: [UInt8], _ i: Int) -> Int32 { Int32(bitPattern: ru32(b, i)) }
}
