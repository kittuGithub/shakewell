import { useState } from "react";
import { Image, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { z } from "zod";
import {
  Body,
  Button,
  Empty,
  Failure,
  Field,
  FlavorPill,
  Screen,
  styles,
  Title,
} from "@/components/ui";
import { flavors } from "@/theme";
import { useSession } from "@/store/session";
import { api, check, edge } from "@/services/api";
import { supabase } from "@/services/supabase";
export default function Studio() {
  const user = useSession((state) => state.session?.user.id);
  const links = useQuery({
    queryKey: ["links", user],
    queryFn: () => api.links(user!),
    enabled: !!user,
  });
  const client = useQueryClient();
  const [venue, setVenue] = useState(""),
    [name, setName] = useState(""),
    [teaser, setTeaser] = useState(""),
    [glassware, setGlassware] = useState(""),
    [price, setPrice] = useState(""),
    [type, setType] = useState<"cocktail" | "mocktail">("cocktail"),
    [tags, setTags] = useState<string[]>([]),
    [photo, setPhoto] = useState<string>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  async function choosePhoto() {
    try {
      const permission = await ImagePicker
        .requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        throw new Error(
          "Photo access is off. Enable it in Settings to publish a drink photo.",
        );
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [4, 5],
        quality: 1,
      });
      const selected = result.assets?.[0];
      if (!result.canceled && selected) {
        const image = await ImageManipulator.manipulateAsync(selected.uri, [{
          resize: { width: 1400 },
        }], { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG });
        setPhoto(image.uri);
      }
    } catch (error) {
      setError(error);
    }
  }
  async function publish() {
    setBusy(true);
    setError(undefined);
    let path: string | undefined;
    try {
      if (!user || !photo) throw new Error("Choose a photo before publishing.");
      const cents = Math.round(Number(price) * 100);
      if (!/^\d+(\.\d{1,2})?$/.test(price) || cents < 0 || cents > 100000) {
        throw new Error(
          "Enter a price from $0 to $1,000 with up to two decimal places.",
        );
      }
      const input = {
        action: "create" as const,
        venue_id: venue || links.data?.[0]?.venue_id || "",
        name: name.trim(),
        photo_path: "",
        type,
        flavor_tags: tags,
        glassware,
        teaser: teaser.trim(),
        price_cents: cents,
      };
      const schema = z.object({
        action: z.literal("create"),
        venue_id: z.uuid(),
        name: z.string().min(2).max(100),
        photo_path: z.string(),
        type: z.enum(["cocktail", "mocktail"]),
        flavor_tags: z.array(z.string()).min(1).max(6),
        glassware: z.string().max(80),
        teaser: z.string().min(1).max(300),
        price_cents: z.number().int().min(0).max(100000),
      });
      schema.parse(input);
      path = `${user}/${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`;
      const bytes = await (await fetch(photo)).arrayBuffer();
      const { error } = await supabase.storage.from("drink-uploads").upload(
        path,
        bytes,
        { contentType: "image/jpeg", upsert: false },
      );
      check(error);
      await edge(
        "publish-drink",
        { ...input, photo_path: path },
        schema,
        z.object({ id: z.uuid() }),
      );
      path = undefined;
      await client.invalidateQueries({ queryKey: ["my-drinks"] });
      await client.invalidateQueries({ queryKey: ["nearby"] });
      setName("");
      setTeaser("");
      setGlassware("");
      setPrice("");
      setTags([]);
      setPhoto(undefined);
      router.replace("/(bartender)/command");
    } catch (error) {
      setError(error);
    } finally {
      if (path) await supabase.storage.from("drink-uploads").remove([path]);
      setBusy(false);
    }
  }
  return (
    <Screen>
      <Title>Create some intrigue.</Title>
      <Body muted>Publish the drink. Keep the recipe behind the bar.</Body>
      {links.error && <Failure error={links.error} />} {links.data?.length === 0
        ? (
          <>
            <Empty
              title="Link your bar first"
              message="Your signature needs a place where people can try it."
            />
            <Button
              label="Link venue"
              onPress={() => router.push("/(bartender)/link-venue")}
            />
          </>
        )
        : (
          <>
            <View style={styles.row}>
              {links.data?.map((link) => (
                <FlavorPill
                  key={link.venue_id}
                  label={link.venues?.name ?? "Venue"}
                  selected={(venue || links.data?.[0]?.venue_id) ===
                    link.venue_id}
                  onPress={() => setVenue(link.venue_id)}
                />
              ))}
            </View>
            {photo && (
              <Image
                source={{ uri: photo }}
                style={{ height: 280, borderRadius: 20 }}
                accessibilityLabel="Selected drink photo"
              />
            )}
            <Button
              label={photo ? "Change photo" : "Choose a drink photo"}
              secondary
              onPress={() => void choosePhoto()}
            />
            <Field
              label="Drink name"
              value={name}
              onChangeText={setName}
              maxLength={100}
            />
            <View style={styles.row}>
              <FlavorPill
                label="Cocktail"
                selected={type === "cocktail"}
                onPress={() => {
                  setType("cocktail");
                  setTags(tags.filter((tag) => tag !== "Zero-Proof"));
                }}
              />
              <FlavorPill
                label="Mocktail"
                selected={type === "mocktail"}
                onPress={() => setType("mocktail")}
              />
            </View>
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
              label="Glassware / vibe"
              value={glassware}
              onChangeText={setGlassware}
              maxLength={80}
            />
            <Field
              label="Mystery teaser · flavors and mood"
              value={teaser}
              onChangeText={setTeaser}
              maxLength={300}
              multiline
            />
            <Field
              label="Price · USD"
              value={price}
              onChangeText={setPrice}
              keyboardType="decimal-pad"
            />
            <Body muted>
              Only upload photos and text you have permission to publish.
              Describe the experience without revealing your recipe or
              ingredient ratios.
            </Body>
            <Button
              label="Publish signature"
              busy={busy}
              onPress={() => void publish()}
            />
          </>
        )}
      {Boolean(error) && <Failure error={error} />}
    </Screen>
  );
}
