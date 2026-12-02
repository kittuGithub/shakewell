import { useEffect, useState } from "react";
import { Alert, Linking, Platform } from "react-native";
import { router } from "expo-router";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import { z } from "zod";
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
import { useSession } from "@/store/session";
import { supabase } from "@/services/supabase";
import { api, check, edge } from "@/services/api";
import { getLocation } from "@/services/device";
export default function Settings() {
  const { profile, session, setProfile } = useSession();
  const [name, setName] = useState(profile?.display_name ?? ""),
    [bio, setBio] = useState(profile?.bio ?? ""),
    [error, setError] = useState<unknown>(),
    [busy, setBusy] = useState(false),
    [alerts, setAlerts] = useState(false);
  useEffect(() => {
    if (session) {
      void supabase.from("notification_preferences").select("opted_in").eq(
        "user_id",
        session.user.id,
      ).maybeSingle().then(({ data, error }) => {
        if (error) setError(error);
        else setAlerts(data?.opted_in ?? false);
      });
    }
  }, [session?.user.id]);
  async function save(role = profile?.role) {
    setBusy(true);
    try {
      if (!session || !role) return false;
      z.string().trim().min(1).max(80).parse(name);
      const { error } = await supabase.rpc("save_profile", {
        p_name: name.trim(),
        p_role: role,
        p_bio: bio,
      });
      check(error);
      setProfile(await api.profile(session.user.id));
      Alert.alert("Profile saved");
      return true;
    } catch (error) {
      setError(error);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function notifications(enable: boolean) {
    setBusy(true);
    try {
      if (!enable) {
        const { error } = await supabase.rpc("save_notification_preferences", {
          p_opted_in: false,
          p_token: null,
          p_lat: null,
          p_lng: null,
        });
        check(error);
        setAlerts(false);
        return;
      }
      if (Platform.OS === "android") {
        await Notifications.setNotificationChannelAsync("default", {
          name: "Nearby drops",
          importance: Notifications.AndroidImportance.DEFAULT,
        });
      }
      const permission = await Notifications.requestPermissionsAsync();
      if (permission.status !== "granted") {
        throw new Error(
          "Notifications are off. Enable them in Settings to receive drops.",
        );
      }
      const projectId = Constants.expoConfig?.extra?.eas?.projectId as
        | string
        | undefined;
      if (!projectId) {
        throw new Error(
          "An EAS project ID is required for push notifications.",
        );
      }
      const location = await getLocation();
      const token = await Notifications.getExpoPushTokenAsync({ projectId });
      const { error } = await supabase.rpc("save_notification_preferences", {
        p_opted_in: true,
        p_token: token.data,
        p_lat: location.latitude,
        p_lng: location.longitude,
      });
      check(error);
      setAlerts(true);
      Alert.alert(
        "Nearby alerts enabled",
        "Your current location is used for up to 24 hours. Refresh it here when you want alerts in a new area.",
      );
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    setBusy(true);
    try {
      await edge(
        "delete-account",
        {},
        z.object({}),
        z.object({ ok: z.boolean() }),
      );
      await supabase.auth.signOut();
      router.replace("/");
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }
  if (!session) {
    return (
      <Screen>
        <Title>Your account</Title>
        <Button
          label="Sign in"
          onPress={() => router.push("/(auth)/welcome")}
        />
      </Screen>
    );
  }
  return (
    <Screen>
      <Title>Your account.</Title>
      <Field
        label="Display name"
        value={name}
        onChangeText={setName}
        maxLength={80}
      />
      <Field
        label="Bio"
        value={bio}
        onChangeText={setBio}
        maxLength={500}
        multiline
      />
      <Button label="Save profile" busy={busy} onPress={() => void save()} />
      <GlassCard>
        <Heading>
          {profile?.role === "bartender"
            ? "Bartender account"
            : "Drink Explorer"}
        </Heading>
        <Button
          label={profile?.role === "bartender"
            ? "Open command center"
            : "Become a bartender"}
          secondary
          onPress={() =>
            profile?.role === "bartender"
              ? router.push("/(bartender)/command")
              : void save("bartender").then((saved) => {
                if (saved) router.replace("/");
              })}
        />
        <Button
          label="Explore nearby"
          secondary
          onPress={() => router.push("/(explorer)/discover")}
        />
      </GlassCard>
      <GlassCard>
        <Heading>Nearby drop alerts</Heading>
        <Body muted>
          Opt in to offers within two miles of the location you share here. We
          use it for alerts for 24 hours, then clear it during hourly cleanup.
          You can clear it at any time.
        </Body>
        <Button
          label={alerts ? "Refresh alert location" : "Enable nearby alerts"}
          busy={busy}
          onPress={() => void notifications(true)}
        />
        {alerts && (
          <Button
            label="Disable alerts and clear location"
            secondary
            onPress={() => void notifications(false)}
          />
        )}
      </GlassCard>
      <Button
        label="Sign out"
        secondary
        onPress={() =>
          void supabase.auth.signOut().then(({ error }) => {
            check(error);
            router.replace("/");
          }).catch(setError)}
      />
      {process.env.EXPO_PUBLIC_TERMS_URL && (
        <Button
          label="Terms"
          secondary
          onPress={() =>
            void Linking.openURL(process.env.EXPO_PUBLIC_TERMS_URL!)}
        />
      )}
      {process.env.EXPO_PUBLIC_PRIVACY_URL && (
        <Button
          label="Privacy"
          secondary
          onPress={() =>
            void Linking.openURL(process.env.EXPO_PUBLIC_PRIVACY_URL!)}
        />
      )}
      {process.env.EXPO_PUBLIC_SUPPORT_URL && (
        <Button
          label="Support"
          secondary
          onPress={() =>
            void Linking.openURL(process.env.EXPO_PUBLIC_SUPPORT_URL!)}
        />
      )}
      <Button
        label="Delete my account and data"
        secondary
        disabled={busy}
        onPress={() =>
          Alert.alert(
            "Permanently delete your account?",
            "Your profiles, drinks, ratings, stamps, and uploaded photos will be removed.",
            [{ text: "Cancel" }, {
              text: "Delete account",
              style: "destructive",
              onPress: () => void remove(),
            }],
          )}
      />
      {Boolean(error) && <Failure error={error} />}
    </Screen>
  );
}
