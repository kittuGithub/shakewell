import { useState } from "react";
import { Alert, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Body,
  Button,
  Failure,
  Field,
  FlavorPill,
  Screen,
  styles,
  Title,
} from "@/components/ui";
import { flavors } from "@/theme";
import { api } from "@/services/api";
import { useSession } from "@/store/session";
export default function Rating() {
  const { drinkId } = useLocalSearchParams<{ drinkId: string }>();
  const { handshake, setHandshake } = useSession();
  const [stars, setStars] = useState(0),
    [tags, setTags] = useState<string[]>([]),
    [review, setReview] = useState("");
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: async () => {
      if (!handshake || Date.parse(handshake.expires_at) <= Date.now()) {
        throw new Error(
          "Verification expired. Return to the venue and scan a fresh code.",
        );
      }
      return api.rate({
        session_id: handshake.verified_session_id,
        drink_id: drinkId,
        stars,
        flavor_tags: tags,
        review,
      });
    },
    onSuccess: async () => {
      setHandshake(null);
      await client.invalidateQueries({ queryKey: ["drinks"] });
      await client.invalidateQueries({ queryKey: ["ratings"] });
      await client.invalidateQueries({ queryKey: ["badges"] });
      Alert.alert("Rating saved", "Thank you for sharing your experience.");
      router.replace("/(explorer)/passport");
    },
  });
  return (
    <Screen>
      <Title>How was your pour?</Title>
      <Body>Your rating is tied to a verified visit.</Body>
      <View style={styles.row}>
        {[1, 2, 3, 4, 5].map((value) => (
          <FlavorPill
            key={value}
            label={`${value} ★`}
            selected={value === stars}
            onPress={() => setStars(value)}
          />
        ))}
      </View>
      <Body muted>Which flavors stood out?</Body>
      <View style={styles.row}>
        {flavors.map((tag) => (
          <FlavorPill
            key={tag}
            label={tag}
            selected={tags.includes(tag)}
            onPress={() =>
              setTags(
                tags.includes(tag)
                  ? tags.filter((item) => item !== tag)
                  : tags.length < 6
                  ? [...tags, tag]
                  : tags,
              )}
          />
        ))}
      </View>
      <Field
        label="Your review · optional"
        value={review}
        onChangeText={setReview}
        multiline
        maxLength={500}
      />
      {mutation.error && <Failure error={mutation.error} />}
      <Button
        label="Submit verified rating"
        busy={mutation.isPending}
        disabled={!stars || !handshake}
        onPress={() => mutation.mutate()}
      />
    </Screen>
  );
}
