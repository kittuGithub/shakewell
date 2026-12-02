import { useState } from "react";
import { Linking } from "react-native";
import { z } from "zod";
import { router } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Body,
  Button,
  Failure,
  Field,
  GlassCard,
  Heading,
  Screen,
  Title,
} from "@/components/ui";
import { edge } from "@/services/api";
import { getLocation } from "@/services/device";
const placeSchema = z.object({
  id: z.string(),
  displayName: z.object({ text: z.string() }).optional(),
  formattedAddress: z.string().optional(),
  googleMapsUri: z.string().optional(),
  attributions: z.array(
    z.object({
      provider: z.string().optional(),
      providerUri: z.string().optional(),
    }),
  ).optional(),
});
export default function LinkVenue() {
  const [results, setResults] = useState<z.infer<typeof placeSchema>[]>([]);
  const [place, setPlace] = useState(""),
    [name, setName] = useState(""),
    [address, setAddress] = useState(""),
    [hours, setHours] = useState(""),
    [lookup, setLookup] = useState<
      {
        id: string;
        displayName?: { text: string };
        formattedAddress?: string;
        googleMapsUri?: string;
        attributions?: { provider?: string; providerUri?: string }[];
      }
    >(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  const client = useQueryClient();
  async function find() {
    setBusy(true);
    setError(undefined);
    try {
      const result = await edge(
        "sync-google-place",
        { action: "search" as const, query: place.trim() },
        z.object({
          action: z.literal("search"),
          query: z.string().min(3).max(200),
        }),
        z.object({ places: z.array(placeSchema) }),
      );
      setResults(result.places);
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }
  async function link() {
    setBusy(true);
    setError(undefined);
    try {
      if (!lookup) throw new Error("Look up a Google place first.");
      const location = await getLocation();
      await edge(
        "sync-google-place",
        {
          action: "link" as const,
          place_id: lookup.id,
          name,
          address,
          hours,
          latitude: location.latitude,
          longitude: location.longitude,
        },
        z.object({
          action: z.literal("link"),
          place_id: z.string(),
          name: z.string().min(1).max(120),
          address: z.string().min(1).max(300),
          hours: z.string().max(1000),
          latitude: z.number(),
          longitude: z.number(),
        }),
        z.object({ venue_id: z.uuid() }),
      );
      await client.invalidateQueries({ queryKey: ["links"] });
      router.replace("/(bartender)/command");
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Screen>
      <Title>Put your bar on the map.</Title>
      <Body>
        Link a Google place, then supply the venue information you have
        permission to publish. Your affiliation appears as self-declared.
      </Body>
      <Field
        label="Find your bar · name and city"
        value={place}
        onChangeText={(value) => {
          setPlace(value);
          setLookup(undefined);
        }}
        autoCapitalize="none"
      />
      <Button label="Search venues" busy={busy} onPress={() => void find()} />
      {results.length > 0 && <Body muted>Results from Google Maps</Body>}
      {results.map((result) => (
        <GlassCard key={result.id}>
          <Heading>{result.displayName?.text ?? "Venue"}</Heading>
          <Body muted>{result.formattedAddress}</Body>
          <Button
            label="Choose this venue"
            secondary
            onPress={() => {
              setLookup(result);
              setResults([]);
            }}
          />
          {result.attributions?.map((attribution, index) => (
            <Body muted key={index}>{attribution.provider}</Body>
          ))}
        </GlassCard>
      ))}
      {lookup && (
        <GlassCard>
          <Heading>{lookup.displayName?.text ?? lookup.id}</Heading>
          <Body>{lookup.formattedAddress}</Body>
          <Body muted>Google Maps</Body>
          {lookup.googleMapsUri && (
            <Button
              label="View on Google Maps"
              secondary
              onPress={() => void Linking.openURL(lookup.googleMapsUri!)}
            />
          )}
          {lookup.attributions?.map((attribution, index) => (
            <Body key={index} muted>{attribution.provider}</Body>
          ))}
        </GlassCard>
      )}
      <Field
        label="Venue name · supplied by you"
        value={name}
        onChangeText={setName}
        maxLength={120}
      />
      <Field
        label="Address · supplied by you"
        value={address}
        onChangeText={setAddress}
        maxLength={300}
      />
      <Field
        label="Opening hours · supplied by you"
        value={hours}
        onChangeText={setHours}
        maxLength={1000}
        multiline
      />
      <Body muted>
        Stand at the venue to save its measured location. Confirm you are
        authorized to publish this venue information.
      </Body>
      {Boolean(error) && <Failure error={error} />}
      <Button
        label="Confirm affiliation and link venue"
        busy={busy}
        disabled={!lookup || !name.trim() || !address.trim()}
        onPress={() => void link()}
      />
    </Screen>
  );
}
