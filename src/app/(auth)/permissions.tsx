import { useState } from "react";
import { router } from "expo-router";
import {
  Body,
  Button,
  Failure,
  GlassCard,
  Heading,
  Screen,
  Title,
} from "@/components/ui";
import { bluetoothPermission, getLocation } from "@/services/device";
export default function Permissions() {
  const [error, setError] = useState<unknown>();
  return (
    <Screen>
      <Title>Your neighborhood, unlocked.</Title>
      <GlassCard>
        <Heading>Location</Heading>
        <Body>
          Find bars near you and confirm you’re at the venue when you check in.
          Location is requested while you use the app.
        </Body>
        <Button
          label="Enable location"
          onPress={() => void getLocation().catch(setError)}
        />
      </GlassCard>
      <GlassCard>
        <Heading>Nearby bartender</Heading>
        <Body>
          Bluetooth can read a bartender’s short-lived check-in code. You can
          also use the QR scanner. iPhone asks for Bluetooth access when you
          start verification.
        </Body>
        <Button
          label="Prepare Bluetooth"
          secondary
          onPress={() => void bluetoothPermission().catch(setError)}
        />
      </GlassCard>
      {Boolean(error) && <Failure error={error} />}
      <Button label="Continue" onPress={() => router.replace("/")} />
    </Screen>
  );
}
