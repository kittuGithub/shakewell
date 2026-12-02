package expo.modules.shakewellproximity

import android.annotation.SuppressLint
import android.bluetooth.*
import android.bluetooth.le.*
import android.os.Handler
import android.os.Looper
import android.os.ParcelUuid
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.UUID

@SuppressLint("MissingPermission")
class ShakewellProximityModule : Module() {
  private val serviceId = UUID.fromString("1efc0001-6697-4bb5-9081-1252f7a9baaa")
  private val valueId = UUID.fromString("1efc0002-6697-4bb5-9081-1252f7a9baaa")
  private val handler = Handler(Looper.getMainLooper())
  private var server: BluetoothGattServer? = null
  private var connection: BluetoothGatt? = null
  private var pending: Promise? = null
  private var token = byteArrayOf()
  private var connecting = false
  private val adapter: BluetoothAdapter?
    get() = (appContext.reactContext?.getSystemService(android.content.Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter

  override fun definition() = ModuleDefinition {
    Name("ShakewellProximity")
    AsyncFunction("startAdvertising") { value: String, promise: Promise ->
      handler.post {
        stop()
        pending = promise
        try {
          val context = appContext.reactContext ?: error("App unavailable")
          val manager = context.getSystemService(android.content.Context.BLUETOOTH_SERVICE) as BluetoothManager
          check(adapter?.isEnabled == true) { "Enable Bluetooth or use QR." }
          check(adapter?.isMultipleAdvertisementSupported == true) { "This phone supports QR verification." }
          token = value.toByteArray(Charsets.UTF_8)
          server = manager.openGattServer(context, serverCallback)
          val service = BluetoothGattService(serviceId, BluetoothGattService.SERVICE_TYPE_PRIMARY)
          service.addCharacteristic(BluetoothGattCharacteristic(valueId, BluetoothGattCharacteristic.PROPERTY_READ, BluetoothGattCharacteristic.PERMISSION_READ))
          check(server?.addService(service) == true) { "Could not start Bluetooth service" }
          handler.postDelayed(timeout, 20000)
        } catch (error: Exception) { fail(error.message ?: "Bluetooth unavailable") }
      }
    }
    AsyncFunction("scan") { promise: Promise ->
      handler.post {
        stop()
        pending = promise
        try {
          check(adapter?.isEnabled == true) { "Enable Bluetooth or scan QR." }
          adapter?.bluetoothLeScanner?.startScan(listOf(ScanFilter.Builder().setServiceUuid(ParcelUuid(serviceId)).build()), ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), scanCallback)
          handler.postDelayed(timeout, 20000)
        } catch (error: Exception) { fail(error.message ?: "Bluetooth permission required") }
      }
    }
    AsyncFunction("stop") { handler.post { stop() } }
    OnDestroy { handler.post { stop() } }
  }
  private val timeout = Runnable { fail("No nearby bartender found. Try their QR code.") }
  private fun fail(message: String) { pending?.reject("BLE_UNAVAILABLE", message, null); pending = null; stop() }
  private fun stop() {
    handler.removeCallbacks(timeout)
    try {
      adapter?.bluetoothLeAdvertiser?.stopAdvertising(advertiseCallback)
      adapter?.bluetoothLeScanner?.stopScan(scanCallback)
      server?.close()
      connection?.close()
    } catch (_: SecurityException) { }
    server = null
    connection = null
    connecting = false
    pending?.reject("BLE_CANCELLED", "Bluetooth check cancelled", null)
    pending = null
  }
  private val advertiseCallback = object : AdvertiseCallback() {
    override fun onStartSuccess(settings: AdvertiseSettings) { handler.removeCallbacks(timeout); pending?.resolve(null); pending = null }
    override fun onStartFailure(code: Int) { fail("Bluetooth broadcast failed ($code). Use QR.") }
  }
  private val serverCallback = object : BluetoothGattServerCallback() {
    override fun onServiceAdded(status: Int, service: BluetoothGattService) {
      if (status != BluetoothGatt.GATT_SUCCESS) { fail("Bluetooth service failed"); return }
      try {
        adapter?.bluetoothLeAdvertiser?.startAdvertising(
          AdvertiseSettings.Builder().setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY).setConnectable(true).build(),
          AdvertiseData.Builder().addServiceUuid(ParcelUuid(serviceId)).build(), advertiseCallback)
      } catch (error: Exception) { fail(error.message ?: "Bluetooth unavailable") }
    }
    override fun onCharacteristicReadRequest(device: BluetoothDevice, requestId: Int, offset: Int, characteristic: BluetoothGattCharacteristic) {
      if (offset > token.size) { server?.sendResponse(device, requestId, BluetoothGatt.GATT_INVALID_OFFSET, offset, null); return }
      server?.sendResponse(device, requestId, BluetoothGatt.GATT_SUCCESS, offset, token.copyOfRange(offset, token.size))
    }
  }
  private val scanCallback = object : ScanCallback() {
    override fun onScanResult(type: Int, result: ScanResult) {
      if (result.rssi < -65 || connecting) return
      connecting = true
      adapter?.bluetoothLeScanner?.stopScan(this)
      connection = result.device.connectGatt(appContext.reactContext, false, gattCallback, BluetoothDevice.TRANSPORT_LE)
    }
    override fun onScanFailed(code: Int) { fail("Bluetooth scan failed ($code)") }
  }
  private val gattCallback = object : BluetoothGattCallback() {
    override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, state: Int) {
      if (status != BluetoothGatt.GATT_SUCCESS) { fail("Bluetooth connection failed"); return }
      if (state == BluetoothProfile.STATE_CONNECTED) gatt.discoverServices()
    }
    override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
      val value = gatt.getService(serviceId)?.getCharacteristic(valueId)
      if (status != BluetoothGatt.GATT_SUCCESS || value == null) { fail("Nearby code unavailable"); return }
      gatt.readCharacteristic(value)
    }
    @Deprecated("Used for Android 12 and earlier")
    override fun onCharacteristicRead(gatt: BluetoothGatt, characteristic: BluetoothGattCharacteristic, status: Int) {
      if (android.os.Build.VERSION.SDK_INT < 33) finishRead(characteristic.value, status)
    }
    override fun onCharacteristicRead(gatt: BluetoothGatt, characteristic: BluetoothGattCharacteristic, value: ByteArray, status: Int) { finishRead(value, status) }
  }
  private fun finishRead(value: ByteArray, status: Int) {
    if (status != BluetoothGatt.GATT_SUCCESS) { fail("Could not read nearby code"); return }
    pending?.resolve(String(value, Charsets.UTF_8))
    pending = null
    stop()
  }
}
