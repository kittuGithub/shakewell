import * as Location from "expo-location";
import * as Haptics from "expo-haptics";
import { Linking, PermissionsAndroid, Platform } from "react-native";
import type { LocationFix } from "./api";

export const haptic = () =>
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() =>
    undefined
  );
export async function getLocation(): Promise<LocationFix> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) {
    throw new Error(
      "Location permission is off. Enable it in Settings to find venues and verify visits.",
    );
  }
  const reading = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.High,
  });
  if (reading.mocked) {
    throw new Error("Use your device’s real location to verify a visit.");
  }
  if (reading.coords.accuracy === null || reading.coords.accuracy > 50) {
    throw new Error(
      "Location is imprecise. Move near a window or outside and try again.",
    );
  }
  return {
    latitude: reading.coords.latitude,
    longitude: reading.coords.longitude,
    accuracy: reading.coords.accuracy,
    timestamp: reading.timestamp,
  };
}
export async function bluetoothPermission() {
  if (Platform.OS === "android" && Number(Platform.Version) >= 31) {
    const permissions = [
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_ADVERTISE,
    ];
    const result = await PermissionsAndroid.requestMultiple(permissions);
    if (
      permissions.some((permission) =>
        result[permission] !== PermissionsAndroid.RESULTS.GRANTED
      )
    ) {
      throw new Error(
        "Bluetooth permission is off. You can scan the bartender’s QR code.",
      );
    }
  }
}
export const openSettings = () => Linking.openSettings();
