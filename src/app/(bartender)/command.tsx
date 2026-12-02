import { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import NfcManager, { Ndef, NfcTech } from "react-native-nfc-manager";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Body,
  Button,
  DrinkCard,
  Empty,
  Failure,
  Field,
  FlavorPill,
  GlassCard,
  Heading,
  Screen,
  Skeleton,
  styles,
  Title,
} from "@/components/ui";
import { api } from "@/services/api";
import { bluetoothPermission, getLocation } from "@/services/device";
import { supabase } from "@/services/supabase";
import { useSession } from "@/store/session";
import Proximity from "shakewell-proximity";
import type { Drink } from "@/services/schemas";
export default function Command() {
  const user = useSession((state) => state.session?.user.id);
  const client = useQueryClient();
  const links = useQuery({
    queryKey: ["links", user],
    queryFn: () => api.links(user!),
    enabled: !!user,
  });
  const drinks = useQuery({
    queryKey: ["my-drinks", user],
    queryFn: () => api.myDrinks(user!),
    enabled: !!user,
  });
  const [venue, setVenue] = useState(""),
    [token, setToken] = useState<{ token: string; expires_at: string }>(),
    [live, setLive] = useState(false),
    [ble, setBle] = useState(false),
    [clock, setClock] = useState(Date.now()),
    [error, setError] = useState<unknown>(),
    [servings, setServings] = useState("10"),
    [minutes, setMinutes] = useState("120"),
    [dropDrink, setDropDrink] = useState("");
  const venueId = venue || links.data?.[0]?.venue_id;
  const ratings = useQuery({
    queryKey: ["ratings", venueId],
    queryFn: () => api.ratings(venueId!),
    enabled: !!venueId,
  });
  useEffect(() => {
    if (!venueId) return;
    const channel = supabase.channel(`bar-${venueId}`).on("postgres_changes", {
      event: "INSERT",
      schema: "public",
      table: "verified_ratings",
      filter: `venue_id=eq.${venueId}`,
    }, () => {
      void client.invalidateQueries({ queryKey: ["ratings", venueId] });
      void client.invalidateQueries({ queryKey: ["my-drinks"] });
    }).subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [venueId, client]);
  useEffect(() => {
    setToken(undefined);
    if (!live || !venueId) return;
    let cancelled = false, inFlight = false;
    async function refresh() {
      if (inFlight) return;
      inFlight = true;
      try {
        const result = await api.generate(venueId!, await getLocation());
        if (!cancelled) {
          setToken(result);
          setError(undefined);
          if (ble) {
            try {
              await bluetoothPermission();
              if (!cancelled) await Proximity.startAdvertising(result.token);
            } catch (error) {
              if (!cancelled) setError(error);
              void Proximity.stop();
            }
          }
        }
      } catch (error) {
        if (!cancelled) {
          setError(error);
          setToken(undefined);
          void Proximity.stop();
        }
      } finally {
        inFlight = false;
      }
    }
    void refresh();
    const refreshTimer = setInterval(() => void refresh(), 50000);
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => {
      cancelled = true;
      clearInterval(refreshTimer);
      clearInterval(timer);
      void Proximity.stop();
    };
  }, [live, venueId, ble]);
  const stock = useMutation({
    mutationFn: ({ id, in_stock }: { id: string; in_stock: boolean }) =>
      api.stock(id, in_stock),
    onMutate: async (change) => {
      await client.cancelQueries({ queryKey: ["my-drinks", user] });
      const previous = client.getQueryData<Drink[]>(["my-drinks", user]);
      client.setQueryData<Drink[]>(
        ["my-drinks", user],
        (old) =>
          old?.map((drink) =>
            drink.id === change.id
              ? { ...drink, in_stock: change.in_stock }
              : drink
          ),
      );
      return { previous };
    },
    onError: (error, _input, context) => {
      client.setQueryData(["my-drinks", user], context?.previous);
      setError(error);
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ["my-drinks", user] });
      void client.invalidateQueries({ queryKey: ["nearby"] });
    },
  });
  const drop = useMutation({
    mutationFn: async () =>
      api.drop(
        dropDrink,
        Number(servings),
        Number(minutes),
        await getLocation(),
      ),
    onSuccess: () =>
      Alert.alert(
        "Drop queued",
        "Nearby opted-in explorers will be notified by the notification worker.",
      ),
  });
  const remaining = token
    ? Math.max(0, Math.ceil((Date.parse(token.expires_at) - clock) / 1000))
    : 0;
  async function writeCoaster() {
    try {
      if (!token || Date.parse(token.expires_at) - Date.now() < 10000) {
        throw new Error("Wait for a fresh code before writing your coaster.");
      }
      if (!await NfcManager.isSupported()) {
        throw new Error("This phone cannot write NFC. Use the live QR code.");
      }
      await NfcManager.start();
      await NfcManager.requestTechnology(NfcTech.Ndef);
      const message = Ndef.encodeMessage([Ndef.textRecord(token.token)]);
      await NfcManager.ndefHandler.writeNdefMessage(message);
      Alert.alert(
        "Coaster ready",
        "Customers can tap it until this code expires. Rewrite it with a fresh code for the next check-in.",
      );
    } catch (error) {
      setError(error);
    } finally {
      await NfcManager.cancelTechnologyRequest().catch(() => undefined);
    }
  }
  return (
    <Screen>
      <View style={[styles.row, { justifyContent: "space-between" }]}>
        <Title>Behind the bar.</Title>
        <Button
          label="Account"
          secondary
          onPress={() => router.push("/settings")}
        />
      </View>
      <View style={styles.row}>
        {links.data?.map((link) => (
          <FlavorPill
            key={link.venue_id}
            label={link.venues?.name ?? "Venue"}
            selected={venueId === link.venue_id}
            onPress={() => setVenue(link.venue_id)}
          />
        ))}
      </View>
      {links.data?.length === 0 && (
        <>
          <Empty
            title="Your bar awaits"
            message="Link a venue, then publish your first signature."
          />
          <Button
            label="Link venue"
            onPress={() => router.push("/(bartender)/link-venue")}
          />
        </>
      )}
      {venueId && (
        <GlassCard>
          <Heading>Bar-Side Handshake</Heading>
          <Body muted>
            Keep this screen open while customers verify. Your fresh location is
            checked on each rotation.
          </Body>
          <Button
            label={live ? "Stop check-in" : "Open live check-in"}
            onPress={() => setLive(!live)}
          />
          {live && (
            <>
              <Button
                label={ble
                  ? "Turn Bluetooth off"
                  : "Also broadcast over Bluetooth"}
                secondary
                onPress={() => setBle(!ble)}
              />
              {token && remaining > 0
                ? (
                  <View
                    style={{
                      padding: 12,
                      backgroundColor: "white",
                      alignSelf: "center",
                      borderRadius: 14,
                    }}
                  >
                    <QRCode value={token.token} size={190} />
                  </View>
                )
                : <Body>Waiting for a fresh code…</Body>}
              <Body muted>
                {remaining > 0
                  ? `Code expires in ${remaining}s`
                  : "Verification is unavailable until the next valid code."}
              </Body>
              <Button
                label="Write current code to NFC coaster"
                secondary
                disabled={!token || remaining < 10}
                onPress={() => void writeCoaster()}
              />
            </>
          )}
        </GlassCard>
      )}
      {(error || links.error || drinks.error) && (
        <Failure error={error ?? links.error ?? drinks.error} />
      )}
      <Heading>Your signatures</Heading>
      {drinks.isPending && <Skeleton />}
      {drinks.data?.filter((drink) => drink.venue_id === venueId).map(
        (drink) => (
          <DrinkCard key={drink.id} drink={drink}>
            <Button
              label={drink.in_stock ? "Mark sold out tonight" : "Mark in stock"}
              secondary
              disabled={stock.isPending}
              onPress={() =>
                stock.mutate({ id: drink.id, in_stock: !drink.in_stock })}
            />
            <Button
              label="Delete signature"
              secondary
              onPress={() =>
                Alert.alert(
                  "Delete signature?",
                  "This removes the drink and its ratings.",
                  [{ text: "Cancel" }, {
                    text: "Delete",
                    style: "destructive",
                    onPress: () =>
                      void api.removeDrink(drink.id).then(() =>
                        client.invalidateQueries({ queryKey: ["my-drinks"] })
                      ).catch(setError),
                  }],
                )}
            />
          </DrinkCard>
        ),
      )}
      <Button
        label="Add signature"
        onPress={() => router.push("/(bartender)/studio")}
      />
      {venueId && (
        <GlassCard>
          <Heading>Tonight’s limited drop</Heading>
          <Body muted>
            Send one venue alert per hour to opted-in explorers whose recent
            location is within two miles.
          </Body>
          <View style={styles.row}>
            {drinks.data?.filter((drink) =>
              drink.venue_id === venueId && drink.in_stock
            ).map((drink) => (
              <FlavorPill
                key={drink.id}
                label={drink.name}
                selected={dropDrink === drink.id}
                onPress={() => setDropDrink(drink.id)}
              />
            ))}
          </View>
          <Field
            label="Servings available"
            value={servings}
            onChangeText={setServings}
            keyboardType="number-pad"
          />
          <Field
            label="Duration in minutes · 15 to 120"
            value={minutes}
            onChangeText={setMinutes}
            keyboardType="number-pad"
          />
          {drop.error && <Failure error={drop.error} />}
          <Button
            label="Broadcast drop"
            busy={drop.isPending}
            disabled={!dropDrink}
            onPress={() => drop.mutate()}
          />
        </GlassCard>
      )}
      <Heading>Live rating feed</Heading>
      {ratings.error && <Failure error={ratings.error} />}
      {ratings.data?.map((rating) => (
        <GlassCard key={rating.id}>
          <Body>
            {"★".repeat(rating.stars)} ·{" "}
            {new Date(rating.created_at).toLocaleTimeString()}
          </Body>
          <Body>{rating.review || "A new verified rating"}</Body>
        </GlassCard>
      ))}
    </Screen>
  );
}
