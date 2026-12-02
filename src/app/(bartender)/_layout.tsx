import { Redirect, Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSession } from "@/store/session";
import { theme } from "@/theme";
import { Screen, Skeleton } from "@/components/ui";
export default function BartenderLayout() {
  const { ready, session, profile } = useSession();
  if (!ready || (session && !profile)) {
    return (
      <Screen>
        <Skeleton />
      </Screen>
    );
  }
  if (!session) return <Redirect href="/(auth)/welcome" />;
  if (profile?.role !== "bartender") {
    return <Redirect href="/(explorer)/discover" />;
  }
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: theme.colors.surface,
          borderTopColor: theme.colors.line,
        },
        tabBarActiveTintColor: theme.colors.amber,
        tabBarInactiveTintColor: theme.colors.muted,
      }}
    >
      <Tabs.Screen
        name="command"
        options={{
          title: "Tonight",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="moon-outline" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="studio"
        options={{
          title: "Studio",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="add-circle-outline" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="link-venue"
        options={{
          title: "Your bar",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="location-outline" color={color} size={size} />
          ),
        }}
      />
    </Tabs>
  );
}
