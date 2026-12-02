import { requireNativeModule } from "expo-modules-core";
type ProximityModule = {
  startAdvertising(token: string): Promise<void>;
  stop(): Promise<void>;
  scan(): Promise<string>;
};
export default requireNativeModule<ProximityModule>("ShakewellProximity");
