import { useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { router, useLocalSearchParams } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import NfcManager, { Ndef, NfcTech } from "react-native-nfc-manager";
import { z } from "zod";
import {
  Body,
  Button,
  Failure,
  GlassCard,
  Heading,
  Screen,
  Title,
} from "@/components/ui";
import { ProximityRadarModal } from "@/components/ProximityRadarModal";
import { api } from "@/services/api";
import { bluetoothPermission, getLocation, haptic } from "@/services/device";
import { useSession } from "@/store/session";
import Proximity from "shakewell-proximity";
export default function Handshake() {
  const { venueId, drinkId, bartenderId } = useLocalSearchParams<
    { venueId: string; drinkId?: string; bartenderId?: string }
  >();
  const [permission, requestPermission] = useCameraPermissions();
  const [scan, setScan] = useState(false),
    [radar, setRadar] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  const locked = useRef(false), mounted = useRef(true);
  const client = useQueryClient();
  const session = useSession((state) => state.session);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      void Proximity.stop();
      void NfcManager.cancelTechnologyRequest().catch(() => undefined);
    };
  }, []);
  async function verify(token: string) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError(undefined);
    try {
      z.uuid().parse(venueId);
      const result = await api.verify(
        token,
        venueId,
        await getLocation(),
        bartenderId,
      );
      if (!mounted.current) return;
      useSession.getState().setHandshake(result);
      await haptic();
      await client.invalidateQueries({ queryKey: ["stamps"] });
      await client.invalidateQueries({ queryKey: ["badges"] });
      setScan(false);
      setRadar(false);
      if (drinkId) router.replace(`/rating/${drinkId}`);
      else {
        Alert.alert(
          "Visit verified",
          "Your passport stamp is ready. Choose a drink to rate.",
        );
        router.back();
      }
    } catch (error) {
      if (mounted.current) {
        setError(error);
        setScan(false);
      }
    } finally {
      locked.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  async function nearby() {
    setError(undefined);
    setRadar(true);
    try {
      await getLocation();
      await bluetoothPermission();
      const token = await Proximity.scan();
      await verify(token);
    } catch (error) {
      setError(error);
    } finally {
      setRadar(false);
    }
  }
  async function nfc() {
    setError(undefined);
    try {
      if (!await NfcManager.isSupported()) {
        throw new Error(
          "NFC is unavailable on this phone. Scan the bartender’s QR code.",
        );
      }
      await NfcManager.start();
      await NfcManager.requestTechnology(NfcTech.Ndef);
      const tag = await NfcManager.getTag();
      const record = tag?.ndefMessage?.[0];
      if (!record) throw new Error("This coaster has no venue link.");
      const recordType = typeof record.type === "string"
        ? record.type
        : String.fromCharCode(...record.type);
      if (recordType === "T") {
        const signedToken = Ndef.text.decodePayload(
          new Uint8Array(record.payload),
        );
        await verify(signedToken);
        return;
      }
      const link = Ndef.uri.decodePayload(new Uint8Array(record.payload));
      const parsed = new URL(link);
      if (
        parsed.protocol !== "shakewell:" || parsed.hostname !== "venue" ||
        parsed.pathname !== `/${venueId}`
      ) throw new Error("This coaster is for a different venue.");
      Alert.alert(
        "Coaster recognized",
        "Ask the bartender for their live QR code or use Bluetooth to finish verification. A static coaster cannot prove a fresh visit.",
      );
    } catch (error) {
      setError(error);
    } finally {
      await NfcManager.cancelTechnologyRequest().catch(() => undefined);
    }
  }
  if (!session) {
    return (
      <Screen>
        <Title>Save your visit</Title>
        <Body>Sign in to collect passport stamps and rate drinks.</Body>
        <Button
          label="Sign in"
          onPress={() => router.replace("/(auth)/welcome")}
        />
      </Screen>
    );
  }
  return (
    <Screen>
      <Title>Meet at the bar.</Title>
      <Body>
        Stay within the venue and ask the bartender to open their check-in code.
        Each code expires after 60 seconds.
      </Body>
      {Boolean(error) && <Failure error={error} />}
      <Button
        label="Find bartender with Bluetooth"
        busy={radar}
        disabled={busy}
        onPress={() => void nearby()}
      />
      <Button
        label="Scan live QR code"
        busy={busy}
        secondary
        onPress={() =>
          void (async () => {
            const result = permission?.granted
              ? permission
              : await requestPermission();
            if (result.granted) setScan(true);
            else {setError(
                new Error(
                  "Camera permission is off. Enable it in Settings or use Bluetooth.",
                ),
              );}
          })()}
      />
      <Button label="Read NFC coaster" secondary onPress={() => void nfc()} />
      {scan && permission?.granted && (
        <>
          <CameraView
            style={{ height: 330, borderRadius: 20 }}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onBarcodeScanned={({ data }) => void verify(data)}
          />
          <Button
            label="Close camera"
            secondary
            onPress={() => setScan(false)}
          />
        </>
      )}
      <GlassCard>
        <Heading>Your visit, verified</Heading>
        <Body muted>
          The code and a fresh location reading unlock one rating for a drink
          made by this bartender. Your rating window lasts 15 minutes.
        </Body>
      </GlassCard>
      <ProximityRadarModal
        visible={radar}
        onCancel={() => {
          void Proximity.stop();
          setRadar(false);
        }}
      />
    </Screen>
  );
}
