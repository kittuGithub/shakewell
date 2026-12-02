import ExpoModulesCore
import CoreBluetooth

public class ShakewellProximityModule: Module {
  private var transport: HandshakeTransport?
  public func definition() -> ModuleDefinition {
    Name("ShakewellProximity")
    AsyncFunction("startAdvertising") { (token: String, promise: Promise) in
      DispatchQueue.main.async {
        self.transport?.stop()
        let transport = HandshakeTransport()
        self.transport = transport
        transport.advertise(token, promise)
      }
    }
    AsyncFunction("scan") { (promise: Promise) in
      DispatchQueue.main.async {
        self.transport?.stop()
        let transport = HandshakeTransport()
        self.transport = transport
        transport.scan(promise)
      }
    }
    AsyncFunction("stop") {
      DispatchQueue.main.async { self.transport?.stop(); self.transport = nil }
    }
    OnDestroy { self.transport?.stop() }
  }
}

final class HandshakeTransport: NSObject, CBPeripheralManagerDelegate, CBCentralManagerDelegate, CBPeripheralDelegate {
  private let service = CBUUID(string: "1EFC0001-6697-4BB5-9081-1252F7A9BAAA")
  private let characteristic = CBUUID(string: "1EFC0002-6697-4BB5-9081-1252F7A9BAAA")
  private var peripheralManager: CBPeripheralManager?
  private var central: CBCentralManager?
  private var peer: CBPeripheral?
  private var payload = Data()
  private var pending: Promise?
  private var timeout: Timer?

  func advertise(_ token: String, _ promise: Promise) {
    payload = Data(token.utf8)
    pending = promise
    peripheralManager = CBPeripheralManager(delegate: self, queue: .main)
    armTimeout()
  }
  func scan(_ promise: Promise) {
    pending = promise
    central = CBCentralManager(delegate: self, queue: .main)
    armTimeout()
  }
  private func armTimeout() {
    timeout = Timer.scheduledTimer(withTimeInterval: 20, repeats: false) { [weak self] _ in
      self?.fail("No nearby bartender found. Try scanning their QR code.")
    }
  }
  private func fail(_ message: String) {
    pending?.reject("BLE_UNAVAILABLE", message)
    pending = nil
    stop()
  }
  func stop() {
    timeout?.invalidate()
    peripheralManager?.stopAdvertising()
    central?.stopScan()
    if let peer = peer { central?.cancelPeripheralConnection(peer) }
    pending?.reject("BLE_CANCELLED", "Bluetooth check cancelled")
    pending = nil
  }
  func peripheralManagerDidUpdateState(_ manager: CBPeripheralManager) {
    guard manager.state != .unknown && manager.state != .resetting else { return }
    guard manager.state == .poweredOn else { fail("Enable Bluetooth or use the QR code."); return }
    let value = CBMutableCharacteristic(type: characteristic, properties: [.read], value: nil, permissions: [.readable])
    let item = CBMutableService(type: service, primary: true)
    item.characteristics = [value]
    manager.add(item)
  }
  func peripheralManager(_ manager: CBPeripheralManager, didAdd service: CBService, error: Error?) {
    if let error = error { fail(error.localizedDescription); return }
    manager.startAdvertising([CBAdvertisementDataServiceUUIDsKey: [self.service]])
  }
  func peripheralManagerDidStartAdvertising(_ manager: CBPeripheralManager, error: Error?) {
    if let error = error { fail(error.localizedDescription); return }
    timeout?.invalidate()
    pending?.resolve(nil)
    pending = nil
  }
  func peripheralManager(_ manager: CBPeripheralManager, didReceiveRead request: CBATTRequest) {
    guard request.offset <= payload.count else { manager.respond(to: request, withResult: .invalidOffset); return }
    request.value = payload.subdata(in: request.offset..<payload.count)
    manager.respond(to: request, withResult: .success)
  }
  func centralManagerDidUpdateState(_ manager: CBCentralManager) {
    guard manager.state != .unknown && manager.state != .resetting else { return }
    guard manager.state == .poweredOn else { fail("Enable Bluetooth or use the QR code."); return }
    manager.scanForPeripherals(withServices: [service])
  }
  func centralManager(_ manager: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
    guard RSSI.intValue >= -65 && RSSI.intValue < 0 && peer == nil else { return }
    peer = peripheral
    manager.stopScan()
    peripheral.delegate = self
    manager.connect(peripheral)
  }
  func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) { peripheral.discoverServices([service]) }
  func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) { fail("Bluetooth connection failed. Try QR.") }
  func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
    if let error = error { fail(error.localizedDescription); return }
    peripheral.services?.forEach { peripheral.discoverCharacteristics([characteristic], for: $0) }
  }
  func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
    if let error = error { fail(error.localizedDescription); return }
    service.characteristics?.filter { $0.uuid == characteristic }.forEach { peripheral.readValue(for: $0) }
  }
  func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
    if let error = error { fail(error.localizedDescription); return }
    guard let value = characteristic.value, let token = String(data: value, encoding: .utf8) else { fail("Invalid nearby code"); return }
    pending?.resolve(token)
    pending = nil
    stop()
  }
}
