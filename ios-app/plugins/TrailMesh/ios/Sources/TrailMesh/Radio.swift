import CoreBluetooth
import CoreLocation
import Foundation

// A Meshtastic radio over Bluetooth (https://meshtastic.org/docs/development/device/client-api/), the same steps as
// android-app/plugins/TrailMesh Radio.java: ask for the radio's setup (want_config_id), read FromRadio until it is empty,
// and again each time FromNum says there is more. Every packet is kept as bytes for the page (nearby.js reads the
// riders' positions from them); here only the radio's own number is read, so the phone's position can be handed to
// it (a Position sent to the radio itself becomes the radio's position, for radios without their own GPS).
// One radio, the rider's own, kept for next time; it links again by itself when it comes back in range.
final class Radio {
    static let SERVICE = CBUUID(string: "6BA1B218-15A8-461F-9FA8-5DCAE273EAFD")
    static let TO = CBUUID(string: "F75C76D2-129E-4DAD-A1DD-7866124401E7")
    static let FROM = CBUUID(string: "2C55E69E-4993-11ED-B878-0242AC120002")
    static let NUM = CBUUID(string: "ED9DA18C-A800-4F66-A670-AA7547E34453")

    weak var mesh: Mesh?
    var state = "none"            // none, linking, linked, lost
    var finding = false
    var name: String { UserDefaults.standard.string(forKey: "tfRadioName") ?? "" }
    var savedId: UUID? { UUID(uuidString: UserDefaults.standard.string(forKey: "tfRadioId") ?? "") }
    private(set) var peripheral: CBPeripheral?
    private var toC: CBCharacteristic?, fromC: CBCharacteristic?
    private var draining = false, again = false
    private var fails = 0   // failed reads in a row: at most 20 retries, then wait for the radio's next notice (N8)
    private var frames: [Data] = []
    private var myNode: UInt32 = 0
    private var lastPos: Double = 0
    private var foundList: [UUID: (p: CBPeripheral, name: String, rssi: Int)] = [:]

    func find(_ cm: CBCentralManager?, _ done: @escaping ([[String: Any]]) -> Void) {
        foundList = [:]
        finding = true
        mesh?.scan()
        DispatchQueue.main.asyncAfter(deadline: .now() + 6) { [weak self] in
            guard let self = self else { return }
            self.finding = false
            self.mesh?.scan()
            done(self.foundList.map { ["id": $0.key.uuidString, "name": $0.value.name, "rssi": $0.value.rssi] }.sorted { ($0["rssi"] as? Int ?? -200) > ($1["rssi"] as? Int ?? -200) })
        }
    }

    func found(_ p: CBPeripheral, _ n: String?, _ rssi: Int) {
        guard finding else { return }
        foundList[p.identifier] = (p, n ?? "Meshtastic", rssi)
    }

    func use(_ id: String, _ cm: CBCentralManager?) {
        if let p = peripheral { cm?.cancelPeripheralConnection(p) }
        peripheral = nil; toC = nil; fromC = nil; myNode = 0; state = "none"
        guard let u = UUID(uuidString: id) else {
            UserDefaults.standard.removeObject(forKey: "tfRadioId")
            UserDefaults.standard.removeObject(forKey: "tfRadioName")
            mesh?.emit?("status", mesh?.status() ?? [:])
            return
        }
        UserDefaults.standard.set(u.uuidString, forKey: "tfRadioId")
        if let f = foundList[u] { UserDefaults.standard.set(f.name, forKey: "tfRadioName") }
        if let c = cm { reconnect(c) }
    }

    func reconnect(_ c: CBCentralManager) {
        guard c.state == .poweredOn, let u = savedId, peripheral == nil || peripheral?.state == .disconnected else { return }
        guard let p = peripheral ?? foundList[u]?.p ?? c.retrievePeripherals(withIdentifiers: [u]).first else { return }
        peripheral = p
        p.delegate = mesh
        state = "linking"
        c.connect(p)
        mesh?.emit?("status", mesh?.status() ?? [:])
    }

    func connected(_ p: CBPeripheral) { p.discoverServices([Radio.SERVICE]) }

    func services(_ p: CBPeripheral) {
        guard let s = p.services?.first(where: { $0.uuid == Radio.SERVICE }) else { return }
        p.discoverCharacteristics([Radio.TO, Radio.FROM, Radio.NUM], for: s)
    }

    func characteristics(_ p: CBPeripheral, _ s: CBService) {
        for c in s.characteristics ?? [] {
            if c.uuid == Radio.TO { toC = c }
            if c.uuid == Radio.FROM { fromC = c }
            if c.uuid == Radio.NUM { p.setNotifyValue(true, for: c) }
        }
        guard let to = toC else { return }
        // want_config_id (ToRadio field 3): the radio answers with its setup, the radios it knows, then what it heard
        p.writeValue(Data([0x18]) + Radio.varint(UInt64(UInt32.random(in: 1...0x7fffffff))), for: to, type: .withResponse)
    }

    func wrote(_ p: CBPeripheral, _ c: CBCharacteristic, _ error: Error?) {
        if c.uuid == Radio.TO { drain() }
    }

    private func drain() {
        guard let p = peripheral, let f = fromC else { return }
        if draining { again = true; return }
        draining = true
        p.readValue(for: f)
    }

    func value(_ p: CBPeripheral, _ c: CBCharacteristic, _ error: Error?) {
        if c.uuid == Radio.NUM { if error == nil { drain() }; return }
        guard c.uuid == Radio.FROM else { return }
        if error != nil {
            // a failed read (often the first one, while the phone and radio pair): not "empty", try again shortly
            draining = false
            fails += 1
            if fails <= 20 { DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in self?.drain() } } else { fails = 0 }
            return
        }
        fails = 0
        let v = c.value ?? Data()
        if v.isEmpty {
            draining = false
            if state != "linked" {
                state = "linked"
                if let n = p.name, !n.isEmpty, name.isEmpty { UserDefaults.standard.set(n, forKey: "tfRadioName") }
                mesh?.radioLinked()
                mesh?.emit?("status", mesh?.status() ?? [:])
            }
            mesh?.emit?("frames", [:])
            if again { again = false; drain() }
            return
        }
        frames.append(v)
        if frames.count > 400 { frames.removeFirst(frames.count - 400) }
        if myNode == 0, let n = Radio.myNodeNum(v) { myNode = n }
        p.readValue(for: c)
    }

    func dropped(_ c: CBCentralManager) {
        draining = false
        guard savedId != nil, let p = peripheral else { state = "none"; return }
        state = "lost"
        c.connect(p)   // waits, and links again when the radio is back in range
        mesh?.emit?("status", mesh?.status() ?? [:])
    }

    func take() -> ([String], Int) {
        let out = frames.map { $0.base64EncodedString() }
        frames = []
        return (out, Int(myNode))
    }

    // Raw ToRadio bytes from the page (a message, a waypoint...)
    func send(_ d: Data) -> Bool {
        guard state == "linked", let p = peripheral, let to = toC, !d.isEmpty, d.count <= 512 else { return false }
        p.writeValue(d, for: to, type: .withResponse)
        return true
    }

    // The phone's position to the radio, at most every 2 minutes
    func fix(_ l: CLLocation) {
        let now = Date().timeIntervalSince1970
        guard state == "linked", myNode != 0, now - lastPos > 120 else { return }
        lastPos = now
        var pos = Data([0x0d]) + Radio.le32(UInt32(bitPattern: Int32((l.coordinate.latitude * 1e7).rounded())))
        pos += Data([0x15]) + Radio.le32(UInt32(bitPattern: Int32((l.coordinate.longitude * 1e7).rounded())))
        if l.verticalAccuracy >= 0 { pos += Data([0x18]) + Radio.varint(UInt64(bitPattern: Int64(Int32(l.altitude.rounded())))) }
        pos += Data([0x25]) + Radio.le32(UInt32(now))
        let data = Data([0x08, 0x03, 0x12]) + Radio.varint(UInt64(pos.count)) + pos                // Data: portnum POSITION_APP, payload
        var pkt = Data([0x15]) + Radio.le32(myNode)                                                  // to: the radio itself
        pkt += Data([0x22]) + Radio.varint(UInt64(data.count)) + data                                // decoded
        pkt += Data([0x35]) + Radio.le32(UInt32.random(in: 1...0x7fffffff))                          // id
        _ = send(Data([0x0a]) + Radio.varint(UInt64(pkt.count)) + pkt)                               // ToRadio.packet
    }

    // FromRadio.my_info (3) . my_node_num (1)
    static func myNodeNum(_ d: Data) -> UInt32? {
        let b = [UInt8](d)
        var i = 0
        while i < b.count {
            guard let t = varint(b, i) else { return nil }
            i = t.1
            let field = t.0 >> 3, wire = t.0 & 7
            if wire == 2 {
                guard let l = varint(b, i) else { return nil }
                let end = l.1 + Int(l.0)
                guard end <= b.count else { return nil }
                if field == 3 {
                    var j = l.1
                    while j < end {
                        guard let t2 = varint(b, j) else { return nil }
                        if t2.0 == 0x08 { return varint(b, t2.1).map { UInt32(truncatingIfNeeded: $0.0) } }
                        guard t2.0 & 7 == 0, let skip = varint(b, t2.1) else { return nil }
                        j = skip.1
                    }
                    return nil
                }
                i = end
            } else if wire == 0 {
                guard let v = varint(b, i) else { return nil }
                i = v.1
            } else if wire == 5 { i += 4 } else if wire == 1 { i += 8 } else { return nil }
        }
        return nil
    }

    static func varint(_ b: [UInt8], _ at: Int) -> (UInt64, Int)? {
        var v: UInt64 = 0, s: UInt64 = 0, i = at
        while i < b.count && s < 64 {
            let x = b[i]; i += 1
            v |= UInt64(x & 0x7f) << s
            if x & 0x80 == 0 { return (v, i) }
            s += 7
        }
        return nil
    }

    static func varint(_ v: UInt64) -> Data {
        var d = Data(), x = v
        while x >= 0x80 { d.append(UInt8(x & 0x7f) | 0x80); x >>= 7 }
        d.append(UInt8(x))
        return d
    }

    static func le32(_ v: UInt32) -> Data { withUnsafeBytes(of: v.littleEndian) { Data($0) } }
}
