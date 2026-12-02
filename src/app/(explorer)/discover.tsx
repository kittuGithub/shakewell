import { useState } from "react";
import { Pressable, View } from "react-native";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";
import Slider from "@react-native-community/slider";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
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
  VibeBadge,
} from "@/components/ui";
import { api, type LocationFix } from "@/services/api";
import { getLocation } from "@/services/device";
import { flavors, theme } from "@/theme";
export default function Discover() {
  const [location, setLocation] = useState<LocationFix>(),
    [radius, setRadius] = useState(3200),
    [type, setType] = useState<string | null>(null),
    [flavor, setFlavor] = useState<string | null>(null),
    [error, setError] = useState<unknown>();
  const geo = useQuery({
    queryKey: ["location"],
    queryFn: getLocation,
    staleTime: 60000,
  });
  const position = location ?? geo.data;
  const query = useQuery({
    queryKey: ["nearby", position?.latitude, position?.longitude, radius, type],
    queryFn: () =>
      api.nearby(position!.latitude, position!.longitude, radius, type),
    enabled: !!position,
  });
  const venues = (query.data ?? []).filter((venue) =>
    !flavor || venue.drinks.some((drink) => drink.flavor_tags.includes(flavor))
  );
  return (
    <Screen>
      <View style={[styles.row, { justifyContent: "space-between" }]}>
        <Title>Find your next pour.</Title>
        <Button
          label="Account"
          secondary
          onPress={() => router.push("/settings")}
        />
      </View>
      <Body muted>
        Local signatures. A little intrigue. Your kind of night.
      </Body>
      <View style={styles.row}>
        {[{ label: "All drinks", value: null }, {
          label: "Cocktails",
          value: "cocktail",
        }, { label: "Mocktails", value: "mocktail" }].map((item) => (
          <FlavorPill
            key={item.label}
            label={item.label}
            selected={type === item.value}
            onPress={() => setType(item.value)}
          />
        ))}
      </View>
      <View style={styles.row}>
        {flavors.map((tag) => (
          <FlavorPill
            key={tag}
            label={tag}
            selected={flavor === tag}
            onPress={() => setFlavor(flavor === tag ? null : tag)}
          />
        ))}
      </View>
      <Body muted>Within {(radius / 1609.344).toFixed(1)} miles</Body>
      <Slider
        accessibilityLabel="Search radius"
        minimumValue={800}
        maximumValue={16000}
        step={800}
        value={radius}
        onSlidingComplete={setRadius}
        minimumTrackTintColor={theme.colors.amber}
        thumbTintColor={theme.colors.amber}
      />
      {position && (
        <MapView
          provider={PROVIDER_GOOGLE}
          style={{ height: 280, borderRadius: 20 }}
          region={{
            latitude: position.latitude,
            longitude: position.longitude,
            latitudeDelta: radius / 40000,
            longitudeDelta: radius / 30000,
          }}
          showsUserLocation
        >
          {venues.map((venue) => (
            <Marker
              key={venue.id}
              coordinate={{
                latitude: venue.latitude,
                longitude: venue.longitude,
              }}
              title={venue.name}
              onPress={() => router.push(`/venue/${venue.id}`)}
              pinColor={theme.colors.amber}
            />
          ))}
        </MapView>
      )}
      {(geo.isPending || query.isFetching) && <Skeleton />}
      {(error || geo.error || query.error) && (
        <Failure
          error={error ?? geo.error ?? query.error}
          retry={() => {
            void geo.refetch();
            void query.refetch();
          }}
        />
      )}
      <Button
        label="Refresh my location"
        secondary
        onPress={() => void getLocation().then(setLocation).catch(setError)}
      />
      {!query.isPending && position && venues.length === 0 && (
        <Empty
          title="A quiet corner of the map"
          message="Try a wider radius or another flavor. New bartender menus will appear here once published."
        />
      )}
      {venues.map((venue) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open ${venue.name}`}
          key={venue.id}
          onPress={() => router.push(`/venue/${venue.id}`)}
        >
          <GlassCard>
            <Heading>{venue.name}</Heading>
            <Body muted>{venue.address}</Body>
            <Body>
              {venue.drinks.length} signatures ·{" "}
              {(venue.distance_meters / 1609.344).toFixed(1)} mi
            </Body>
            {venue.vibe && <VibeBadge vibe={venue.vibe} />}
          </GlassCard>
        </Pressable>
      ))}
    </Screen>
  );
}
