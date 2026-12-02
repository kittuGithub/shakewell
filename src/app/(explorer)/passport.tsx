import { useEffect, useRef, useState } from "react";
import { Animated, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import ViewShot from "react-native-view-shot";
import * as Sharing from "expo-sharing";
import {
  Body,
  Button,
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
import { SocialStoryCard } from "@/components/SocialStoryCard";
import { api } from "@/services/api";
import { useSession } from "@/store/session";
import { haptic } from "@/services/device";
export default function Passport() {
  const session = useSession((state) => state.session);
  const stamps = useQuery({
    queryKey: ["stamps", session?.user.id],
    queryFn: api.stamps,
    enabled: !!session,
  });
  const badges = useQuery({
    queryKey: ["badges", session?.user.id],
    queryFn: api.badges,
    enabled: !!session,
  });
  const [selected, setSelected] = useState(0),
    [error, setError] = useState<unknown>();
  const shot = useRef<ViewShot>(null);
  const scale = useRef(new Animated.Value(0.8)).current;
  useEffect(() => {
    if (stamps.data?.length) {
      void haptic();
      Animated.spring(scale, { toValue: 1, useNativeDriver: true }).start();
    }
  }, [stamps.data?.length, scale]);
  async function share() {
    try {
      if (!await Sharing.isAvailableAsync()) {
        throw new Error("Sharing is unavailable on this device.");
      }
      const uri = await shot.current?.capture?.();
      if (!uri) throw new Error("Could not create your story card.");
      await Sharing.shareAsync(uri, {
        mimeType: "image/png",
        dialogTitle: "Share your ShakeWell passport",
      });
    } catch (error) {
      setError(error);
    }
  }
  if (!session) {
    return (
      <Screen>
        <Title>Your nights, collected.</Title>
        <Empty
          title="Start your passport"
          message="Sign in, visit a venue, and verify with a bartender to collect your first stamp."
        />
        <Button
          label="Sign in"
          onPress={() => router.push("/(auth)/welcome")}
        />
      </Screen>
    );
  }
  const current = stamps.data?.[selected];
  return (
    <Screen>
      <Title>Your passport.</Title>
      <Body muted>
        {stamps.data?.length ?? 0} stamps · every one a night out
      </Body>
      <View style={styles.row}>
        {badges.data?.map((badge) => (
          <FlavorPill key={badge.badge} label={`✦ ${badge.badge}`} />
        ))}
      </View>
      {stamps.isPending && <Skeleton />}
      {(error || stamps.error || badges.error) && (
        <Failure error={error ?? stamps.error ?? badges.error} />
      )} {stamps.data?.length === 0 && (
        <Empty
          title="Your first stamp awaits"
          message="Visit a venue and complete a Bar-Side Handshake. Collect five venues for Craft Connoisseur or rate three different mocktails for Zero-Proof Explorer."
        />
      )}
      {current && (
        <>
          <Animated.View
            style={{ alignItems: "center", transform: [{ scale }] }}
          >
            <ViewShot
              ref={shot}
              options={{ format: "png", quality: 1, result: "tmpfile" }}
            >
              <SocialStoryCard
                name={current.venues?.name ?? "A memorable night"}
                date={new Date(current.created_at).toLocaleDateString()}
                count={stamps.data?.length ?? 0}
              />
            </ViewShot>
          </Animated.View>
          <Button label="Share your story card" onPress={() => void share()} />
          <Body muted>
            Choose a compatible app from your phone’s share sheet to post or
            save the image.
          </Body>
        </>
      )}
      {stamps.data?.map((stamp, index) => (
        <GlassCard key={stamp.id}>
          <Heading>{stamp.venues?.name ?? "Venue"}</Heading>
          <Body muted>{new Date(stamp.created_at).toLocaleDateString()}</Body>
          <Button
            label="Choose stamp"
            secondary
            onPress={() => setSelected(index)}
          />
        </GlassCard>
      ))}
    </Screen>
  );
}
