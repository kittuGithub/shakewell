import React, { useEffect, useRef } from "react";
import {
  ActivityIndicator,
  Animated,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BlurView } from "expo-blur";
import { theme } from "@/theme";
import { haptic, openSettings } from "@/services/device";
import { supabase } from "@/services/supabase";
import type { Drink } from "@/services/schemas";
export const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: 20, gap: 16, paddingBottom: 48 },
  title: {
    fontFamily: theme.fonts.heading,
    fontSize: 34,
    fontWeight: "700",
    color: theme.colors.text,
    letterSpacing: -1,
  },
  heading: {
    fontFamily: theme.fonts.heading,
    fontSize: 23,
    color: theme.colors.text,
  },
  text: {
    fontFamily: theme.fonts.body,
    fontSize: 16,
    lineHeight: 24,
    color: theme.colors.text,
  },
  muted: {
    fontFamily: theme.fonts.body,
    fontSize: 14,
    lineHeight: 21,
    color: theme.colors.muted,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flexWrap: "wrap",
  },
  input: {
    fontFamily: theme.fonts.body,
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: 12,
    padding: 15,
    color: theme.colors.text,
    fontSize: 16,
    backgroundColor: theme.colors.surface,
  },
});
export function Screen(
  { children, scroll = true }: { children: React.ReactNode; scroll?: boolean },
) {
  return (
    <SafeAreaView style={styles.page} edges={["top", "left", "right"]}>
      {scroll
        ? (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.content}
          >
            {children}
          </ScrollView>
        )
        : <View style={[styles.content, { flex: 1 }]}>{children}</View>}
    </SafeAreaView>
  );
}
export function Title({ children }: { children: React.ReactNode }) {
  return <Text accessibilityRole="header" style={styles.title}>{children}
  </Text>;
}
export function Heading({ children }: { children: React.ReactNode }) {
  return (
    <Text accessibilityRole="header" style={styles.heading}>{children}</Text>
  );
}
export function Body(
  { children, muted = false }: { children: React.ReactNode; muted?: boolean },
) {
  return <Text style={muted ? styles.muted : styles.text}>{children}</Text>;
}
export function Button(
  { label, onPress, busy = false, secondary = false, disabled = false }: {
    label: string;
    onPress: () => void;
    busy?: boolean;
    secondary?: boolean;
    disabled?: boolean;
  },
) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={() => {
        void haptic();
        onPress();
      }}
      style={({ pressed }) => ({
        minHeight: 50,
        padding: 14,
        borderRadius: 14,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: secondary ? theme.colors.elevated : theme.colors.amber,
        opacity: disabled || busy ? 0.45 : pressed ? 0.7 : 1,
      })}
    >
      {busy
        ? (
          <ActivityIndicator
            color={secondary ? theme.colors.text : theme.colors.background}
          />
        )
        : (
          <Text
            style={{
              fontSize: 16,
              fontWeight: "700",
              color: secondary ? theme.colors.text : theme.colors.background,
            }}
          >
            {label}
          </Text>
        )}
    </Pressable>
  );
}
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Body muted>{label}</Body>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={theme.colors.muted}
        style={styles.input}
        autoCapitalize="sentences"
        {...props}
      />
    </View>
  );
}
export function GlassCard(
  { children, style }: { children: React.ReactNode; style?: ViewStyle },
) {
  return (
    <BlurView
      intensity={20}
      tint="dark"
      style={[{
        borderRadius: 20,
        overflow: "hidden",
        borderWidth: 1,
        borderColor: theme.colors.line,
        padding: 18,
        gap: 10,
        backgroundColor: "#191D23DD",
      }, style]}
    >
      {children}
    </BlurView>
  );
}
export function FlavorPill(
  { label, selected = false, onPress }: {
    label: string;
    selected?: boolean;
    onPress?: () => void;
  },
) {
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : "text"}
      accessibilityState={{ selected }}
      onPress={() => {
        void haptic();
        onPress?.();
      }}
      disabled={!onPress}
      style={{
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 24,
        borderWidth: 1,
        borderColor: selected ? theme.colors.amber : theme.colors.line,
        backgroundColor: selected ? "#F5A62322" : theme.colors.surface,
        minHeight: 44,
        justifyContent: "center",
      }}
    >
      <Text
        style={{
          color: selected ? theme.colors.amber : theme.colors.text,
          fontSize: 14,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
export function VibeBadge({ vibe }: { vibe: string }) {
  return (
    <Text style={{ color: theme.colors.success, fontSize: 14 }}>● {vibe}</Text>
  );
}
export function Empty({ title, message }: { title: string; message: string }) {
  return (
    <GlassCard>
      <Text
        style={{ fontSize: 40, color: theme.colors.amber }}
        accessibilityElementsHidden
      >
        ✦
      </Text>
      <Heading>{title}</Heading>
      <Body muted>{message}</Body>
    </GlassCard>
  );
}
export function Failure(
  { error, retry }: { error: unknown; retry?: () => void },
) {
  return (
    <GlassCard>
      <Text
        accessibilityRole="alert"
        style={{ color: theme.colors.danger, fontSize: 15 }}
      >
        {error instanceof Error
          ? error.message
          : "Something went wrong. Please try again."}
      </Text>
      {retry && <Button label="Try again" secondary onPress={retry} />}
      <Button
        label="Open device settings"
        secondary
        onPress={() => void openSettings()}
      />
    </GlassCard>
  );
}
export function Skeleton() {
  const opacity = useRef(new Animated.Value(0.4)).current;
  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 1,
          duration: 700,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.4,
          duration: 700,
          useNativeDriver: true,
        }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [opacity]);
  return (
    <Animated.View
      accessibilityLabel="Loading"
      style={{
        height: 150,
        borderRadius: 20,
        backgroundColor: theme.colors.elevated,
        opacity,
      }}
    />
  );
}
export function DrinkCard(
  { drink, children }: { drink: Drink; children?: React.ReactNode },
) {
  const photo =
    supabase.storage.from("drink-photos").getPublicUrl(drink.photo_path).data
      .publicUrl;
  return (
    <GlassCard style={{ padding: 0 }}>
      <Image
        source={{ uri: photo }}
        accessibilityLabel={drink.name}
        style={{ width: "100%", height: 240 }}
        resizeMode="cover"
      />
      <View style={{ padding: 18, gap: 10 }}>
        <View style={[styles.row, { justifyContent: "space-between" }]}>
          <Heading>{drink.name}</Heading>
          <Body>
            {new Intl.NumberFormat("en-US", {
              style: "currency",
              currency: drink.currency,
            }).format(drink.price_cents / 100)}
          </Body>
        </View>
        <Body>{drink.teaser}</Body>
        <View style={styles.row}>
          {drink.flavor_tags.map((tag) => <FlavorPill key={tag} label={tag} />)}
        </View>
        <Body muted>
          {drink.glassware} ·{" "}
          {drink.type === "mocktail" ? "Mocktail" : "Cocktail"} ·{" "}
          {drink.in_stock ? "Available tonight" : "Sold out"}
        </Body>
        <Body muted>
          {drink.rating_count
            ? `${
              drink.average_rating.toFixed(1)
            } ★ · ${drink.rating_count} verified ratings`
            : "Be the first to rate after your visit"}
        </Body>
        {children}
      </View>
    </GlassCard>
  );
}
