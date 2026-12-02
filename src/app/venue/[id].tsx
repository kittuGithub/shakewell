import { router, useLocalSearchParams } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, Linking, View } from "react-native";
import { z } from "zod";
import {
  Body,
  Button,
  DrinkCard,
  Empty,
  Failure,
  FlavorPill,
  GlassCard,
  Heading,
  Screen,
  Skeleton,
  styles,
  Title,
} from "@/components/ui";
import { api, check } from "@/services/api";
import { supabase } from "@/services/supabase";
import { useSession } from "@/store/session";
import type { Drink } from "@/services/schemas";
function Signature({ drink }: { drink: Drink }) {
  const profile = useQuery({
    queryKey: ["profile", drink.bartender_id],
    queryFn: () => api.profile(drink.bartender_id),
  });
  const { session, handshake } = useSession();
  const client = useQueryClient();
  async function report() {
    if (!session) {
      router.push("/(auth)/welcome");
      return;
    }
    const { error } = await supabase.from("content_reports").insert({
      reporter_id: session.user.id,
      drink_id: drink.id,
      reason:
        "Flagged for safety or inappropriate content; moderator review requested.",
    });
    check(error);
    Alert.alert(
      "Report received",
      "The moderation team can review this drink.",
    );
  }
  async function block() {
    if (!session) {
      router.push("/(auth)/welcome");
      return;
    }
    const { error } = await supabase.from("user_blocks").insert({
      user_id: session.user.id,
      blocked_id: drink.bartender_id,
    });
    check(error);
    await client.invalidateQueries({ queryKey: ["blocks"] });
    await client.invalidateQueries({ queryKey: ["nearby"] });
  }
  return (
    <DrinkCard drink={drink}>
      <Body>By {profile.data?.display_name ?? "Bartender"}</Body>
      {profile.data?.bio && <Body muted>{profile.data.bio}</Body>}
      <Body muted>Venue affiliation is self-declared.</Body>
      {session?.user.id !== drink.bartender_id && (
        <>
          <Button
            label="Rate this drink"
            onPress={() => {
              if (!session) {
                router.push("/(auth)/welcome");
                return;
              }
              if (
                handshake?.venue_id === drink.venue_id &&
                handshake.bartender_id === drink.bartender_id &&
                Date.parse(handshake.expires_at) > Date.now()
              ) router.push(`/rating/${drink.id}`);
              else {router.push({
                  pathname: "/handshake/[venueId]",
                  params: {
                    venueId: drink.venue_id,
                    drinkId: drink.id,
                    bartenderId: drink.bartender_id,
                  },
                });}
            }}
          />
          <View style={styles.row}>
            <Button
              label="Report"
              secondary
              onPress={() =>
                void report().catch((error) =>
                  Alert.alert("Could not report", error.message)
                )}
            />
            <Button
              label="Block creator"
              secondary
              onPress={() =>
                Alert.alert(
                  "Hide this creator?",
                  "Their drinks and reviews will be hidden from your account.",
                  [{ text: "Cancel" }, {
                    text: "Block",
                    onPress: () =>
                      void block().catch((error) =>
                        Alert.alert("Could not block", error.message)
                      ),
                  }],
                )}
            />
          </View>
        </>
      )}
    </DrinkCard>
  );
}
export default function VenueScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = z.uuid().safeParse(params.id);
  const venueId = id.success ? id.data : "";
  const venue = useQuery({
    queryKey: ["venue", venueId],
    queryFn: () => api.venue(venueId),
    enabled: !!venueId,
  });
  const drinks = useQuery({
    queryKey: ["drinks", venueId],
    queryFn: () => api.drinks(venueId),
    enabled: !!venueId,
  });
  const ratings = useQuery({
    queryKey: ["ratings", venueId],
    queryFn: () => api.ratings(venueId),
    enabled: !!venueId,
  });
  const { session } = useSession();
  const [error, setError] = useState<unknown>();
  const blocks = useQuery({
    queryKey: ["blocks", session?.user.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("user_blocks").select(
        "blocked_id",
      );
      check(error);
      return z.array(z.object({ blocked_id: z.uuid() })).parse(data).map(
        (row) => row.blocked_id,
      );
    },
    enabled: !!session,
  });
  async function vibe(value: string) {
    const { error } = await supabase.rpc("cast_vibe", {
      p_venue: venueId,
      p_vibe: value,
    });
    check(error);
    Alert.alert("Vibe updated", value);
  }
  if (!id.success) {
    return (
      <Screen>
        <Failure error={new Error("Invalid venue link")} />
      </Screen>
    );
  }
  return (
    <Screen>
      {venue.isPending && <Skeleton />}
      {venue.data && (
        <>
          <Title>{venue.data.name}</Title>
          <Body muted>{venue.data.address}</Body>
          <Body>{venue.data.hours}</Body>
          <Button
            label="Directions"
            secondary
            onPress={() =>
              void Linking.openURL(
                `https://www.google.com/maps/dir/?api=1&destination=${venue.data.latitude},${venue.data.longitude}`,
              )}
          />
          <Heading>Tonight’s mystery menu</Heading>
          <Body muted>
            The flavors give you a hint. Your bartender keeps the recipe.
          </Body>
          <Button
            label="Bar-Side Handshake"
            onPress={() =>
              session
                ? router.push(`/handshake/${venueId}`)
                : router.push("/(auth)/welcome")}
          />
          <GlassCard>
            <Heading>How’s the room?</Heading>
            <Body muted>Verify your visit to share the current vibe.</Body>
            <View style={styles.row}>
              {["Chill", "Lively", "Packed"].map((value) => (
                <FlavorPill
                  key={value}
                  label={value}
                  onPress={() => void vibe(value).catch(setError)}
                />
              ))}
            </View>
          </GlassCard>
        </>
      )}
      {(error || venue.error || drinks.error || ratings.error) && (
        <Failure
          error={error ?? venue.error ?? drinks.error ?? ratings.error}
        />
      )}
      {drinks.data?.filter((drink) =>
        !blocks.data?.includes(drink.bartender_id)
      ).map((drink) => <Signature key={drink.id} drink={drink} />)}
      {drinks.data?.length === 0 && (
        <Empty
          title="The menu is coming"
          message="This venue has no signatures published yet."
        />
      )}
      <Heading>Verified experiences</Heading>
      {ratings.data?.filter((rating) => !blocks.data?.includes(rating.user_id))
        .map((rating) => (
          <GlassCard key={rating.id}>
            <Body>
              {"★".repeat(rating.stars)} ·{" "}
              {new Date(rating.created_at).toLocaleDateString()}
            </Body>
            <Body>{rating.review || "A verified visit, rated."}</Body>
            {session && (
              <Button
                label="Report review"
                secondary
                onPress={() =>
                  void Promise.resolve(
                    supabase.from("content_reports").insert({
                      reporter_id: session.user.id,
                      rating_id: rating.id,
                      reason: "Review flagged for moderator review.",
                    }),
                  ).then(({ error }) => {
                    check(error);
                    Alert.alert("Report received");
                  }).catch(setError)}
              />
            )}
          </GlassCard>
        ))}
    </Screen>
  );
}
