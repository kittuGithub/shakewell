import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "ShakeWell",
  slug: "shakewell",
  scheme: "shakewell",
  version: "1.0.0",
  icon: "./assets/icon.png",
  splash: {
    image: "./assets/icon.png",
    resizeMode: "contain",
    backgroundColor: "#0D0F12",
  },
  orientation: "portrait",
  userInterfaceStyle: "dark",
  ios: {
    bundleIdentifier: "com.shakewell.mobile",
    supportsTablet: true,
    config: { googleMapsApiKey: process.env.GOOGLE_MAPS_IOS_KEY },
    infoPlist: {
      NSLocationWhenInUseUsageDescription:
        "Find nearby bars and verify your visit when you check in.",
      NSBluetoothAlwaysUsageDescription:
        "Connect to a nearby bartender to verify your visit.",
      NSCameraUsageDescription: "Scan the bartender’s rotating QR code.",
      NSPhotoLibraryUsageDescription: "Choose a photo of your signature drink.",
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: "com.shakewell.mobile",
    config: {
      googleMaps: { apiKey: process.env.GOOGLE_MAPS_ANDROID_KEY ?? "" },
    },
    permissions: [
      "ACCESS_FINE_LOCATION",
      "ACCESS_COARSE_LOCATION",
      "BLUETOOTH_SCAN",
      "BLUETOOTH_CONNECT",
      "BLUETOOTH_ADVERTISE",
      "NFC",
      "POST_NOTIFICATIONS",
    ],
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    "expo-notifications",
    ["expo-camera", {
      cameraPermission: "Scan the bartender’s rotating QR code.",
      recordAudioAndroid: false,
    }],
    ["expo-image-picker", {
      photosPermission: "Choose your signature drink photo.",
      microphonePermission: false,
    }],
    ["react-native-nfc-manager", {
      nfcPermission: "Read a coaster to open its venue.",
    }],
  ],
  extra: { eas: { projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID } },
};
export default config;
