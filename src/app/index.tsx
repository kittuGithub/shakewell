import { Redirect } from "expo-router";
import { useSession } from "@/store/session";
import { Screen, Skeleton, Title } from "@/components/ui";
export default function Index() {
  const { ready, session, profile } = useSession();
  if (!ready || (session && !profile)) {
    return (
      <Screen>
        <Title>ShakeWell</Title>
        <Skeleton />
      </Screen>
    );
  }
  if (!session) return <Redirect href="/(auth)/welcome" />;
  return (
    <Redirect
      href={profile?.role === "bartender"
        ? "/(bartender)/command"
        : "/(explorer)/discover"}
    />
  );
}
