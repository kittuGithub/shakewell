import { useEffect, useState } from "react";
import {
  DMSans_400Regular,
  DMSans_700Bold,
  useFonts,
} from "@expo-google-fonts/dm-sans";
import { AppState, Text, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import {
  focusManager,
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import NetInfo from "@react-native-community/netinfo";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as Notifications from "expo-notifications";
import * as SplashScreen from "expo-splash-screen";
import { z } from "zod";
import { configured, supabase } from "@/services/supabase";
import { api } from "@/services/api";
import { useSession } from "@/store/session";
import { theme } from "@/theme";
import { AgeGate } from "@/components/AgeGate";
import { Body, Button, Failure, Screen, Title } from "@/components/ui";
const client = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30000, retry: 1 },
    mutations: { retry: false },
  },
});
void SplashScreen.preventAutoHideAsync();
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});
export default function Root() {
  const [fontsLoaded, fontError] = useFonts({
    DMSans_400Regular,
    DMSans_700Bold,
  });
  useEffect(() => {
    if (fontsLoaded || fontError) void SplashScreen.hideAsync();
  }, [fontsLoaded, fontError]);
  const [offline, setOffline] = useState(false);
  const [authError, setAuthError] = useState<unknown>(null);
  const router = useRouter();
  const state = useSession();
  useEffect(() => {
    if (!configured) {
      state.setReady();
      return;
    }
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        const previous = useSession.getState().session?.user.id;
        state.setSession(session);
        if (previous !== session?.user.id) client.clear();
        state.setReady();
      },
    );
    supabase.auth.getSession().then(({ data, error }) => {
      if (error) setAuthError(error);
      state.setSession(data.session);
      state.setReady();
    });
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!state.session) {
      state.setProfile(null);
      return;
    }
    let active = true;
    api.profile(state.session.user.id).then((profile) => {
      if (active) {
        state.setProfile(profile);
        setAuthError(null);
      }
    }).catch((error) => {
      if (active) setAuthError(error);
    });
    return () => {
      active = false;
    };
  }, [state.session?.user.id]);
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((info) => {
      const online = info.isConnected !== false &&
        info.isInternetReachable !== false;
      setOffline(!online);
      onlineManager.setOnline(online);
    });
    const listener = AppState.addEventListener(
      "change",
      (status) => focusManager.setFocused(status === "active"),
    );
    const subscription = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const id = z.uuid().safeParse(
          response.notification.request.content.data.venue_id,
        );
        if (id.success) router.push(`/venue/${id.data}`);
      },
    );
    return () => {
      unsubscribe();
      listener.remove();
      subscription.remove();
    };
  }, []);
  if (!fontsLoaded && !fontError) return null;
  if (!configured) {
    return (
      <SafeAreaProvider>
        <Screen>
          <Title>Connect ShakeWell</Title>
          <Body>
            Add the Supabase URL and public anon key to .env, then restart Expo.
            See README.md for setup.
          </Body>
        </Screen>
      </SafeAreaProvider>
    );
  }
  if (authError) {
    return (
      <SafeAreaProvider>
        <Screen>
          <Title>Connection interrupted</Title>
          <Failure error={authError} />
          <Button
            label="Retry account loading"
            onPress={() => {
              if (state.session) {
                api.profile(state.session.user.id).then((profile) => {
                  state.setProfile(profile);
                  setAuthError(null);
                }).catch(setAuthError);
              } else setAuthError(null);
            }}
          />
          <Button
            label="Sign out"
            secondary
            onPress={() =>
              void supabase.auth.signOut().then(() => setAuthError(null))}
          />
        </Screen>
      </SafeAreaProvider>
    );
  }
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={client}>
        <StatusBar style="light" />
        <AgeGate>
          <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
            {offline && (
              <Text
                accessibilityRole="alert"
                style={{
                  padding: 12,
                  backgroundColor: theme.colors.amber,
                  color: theme.colors.background,
                }}
              >
                You’re offline. Saved results may be shown. Verification
                requires a connection.
              </Text>
            )}
            <Stack
              screenOptions={{
                headerStyle: { backgroundColor: theme.colors.background },
                headerTintColor: theme.colors.text,
                contentStyle: { backgroundColor: theme.colors.background },
                headerBackTitle: "Back",
              }}
            >
              <Stack.Screen name="index" options={{ headerShown: false }} />
              <Stack.Screen name="(auth)" options={{ headerShown: false }} />
              <Stack.Screen
                name="(explorer)"
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="(bartender)"
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="venue/[id]"
                options={{ title: "Secret menu" }}
              />
              <Stack.Screen
                name="handshake/[venueId]"
                options={{ title: "Bar-Side Handshake" }}
              />
              <Stack.Screen
                name="rating/[drinkId]"
                options={{ title: "Your experience" }}
              />
              <Stack.Screen
                name="settings"
                options={{ title: "Your account" }}
              />
            </Stack>
          </View>
        </AgeGate>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
