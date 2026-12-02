import { useEffect, useState } from "react";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import { supabase } from "@/services/supabase";
import { check } from "@/services/api";
import { Body, Button, Failure, Field, Screen, Title } from "@/components/ui";
export default function Callback() {
  const url = Linking.useURL();
  const [password, setPassword] = useState(""),
    [error, setError] = useState<unknown>(),
    [ready, setReady] = useState(false);
  useEffect(() => {
    if (!url) return;
    void (async () => {
      try {
        const parsed = new URL(url);
        const params = new URLSearchParams(
          parsed.hash.slice(1) || parsed.search.slice(1),
        );
        const access_token = params.get("access_token"),
          refresh_token = params.get("refresh_token"),
          code = params.get("code");
        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          check(error);
        } else if (access_token && refresh_token) {
          const { error } = await supabase.auth.setSession({
            access_token,
            refresh_token,
          });
          check(error);
        } else {throw new Error(
            "Open a fresh confirmation or recovery link from your email.",
          );}
        setReady(true);
      } catch (error) {
        setError(error);
      }
    })();
  }, [url]);
  return (
    <Screen>
      <Title>Account recovery</Title>
      <Body>Set a new password, or continue after confirming your email.</Body>
      {Boolean(error) && <Failure error={error} />}
      <Field
        label="New password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
      />
      <Button
        label="Update password"
        disabled={!ready || password.length < 10}
        onPress={() =>
          void supabase.auth.updateUser({ password }).then(({ error }) => {
            check(error);
            router.replace("/");
          }).catch(setError)}
      />
      <Button
        label="Continue"
        secondary
        disabled={!ready}
        onPress={() => router.replace("/")}
      />
    </Screen>
  );
}
