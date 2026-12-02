import { useState } from "react";
import { router } from "expo-router";
import { Linking, View } from "react-native";
import {
  Body,
  Button,
  Failure,
  Field,
  FlavorPill,
  GlassCard,
  Heading,
  Screen,
  styles,
  Title,
} from "@/components/ui";
import { supabase } from "@/services/supabase";
import { api, check } from "@/services/api";
import { useSession } from "@/store/session";
import { z } from "zod";
export default function Welcome() {
  const [role, setRole] = useState<"explorer" | "bartender">("explorer");
  const [accepted, setAccepted] = useState(false);
  const termsUrl = process.env.EXPO_PUBLIC_TERMS_URL;
  const privacyUrl = process.env.EXPO_PUBLIC_PRIVACY_URL;
  const [register, setRegister] = useState(false),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [name, setName] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>(),
    [message, setMessage] = useState("");
  async function submit() {
    setBusy(true);
    setError(undefined);
    setMessage("");
    try {
      z.email().parse(email.trim());
      z.string().min(10).parse(password);
      if (register) {
        if (!accepted || !termsUrl || !privacyUrl) {
          throw new Error(
            "Registration requires acceptance of the published Terms and Privacy Policy. Please try again when they are available.",
          );
        }
        const result = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: "shakewell://auth/callback",
            data: {
              display_name: z.string().trim().min(1).max(80).parse(name),
              role,
            },
          },
        });
        check(result.error);
        if (!result.data.session) {
          setMessage(
            "Check your email to confirm your account, then return here to sign in.",
          );
          setRegister(false);
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        check(error);
      }
      const { data } = await supabase.auth.getUser();
      if (register && data.user) {
        const { error } = await supabase.rpc("save_profile", {
          p_name: name.trim(),
          p_role: role,
          p_bio: "",
        });
        check(error);
        useSession.getState().setProfile(await api.profile(data.user.id));
      }
      router.replace("/(auth)/permissions");
    } catch (error) {
      setError(
        error instanceof z.ZodError
          ? new Error(
            "Enter a valid email, a password of at least 10 characters, and your name when registering.",
          )
          : error,
      );
    } finally {
      setBusy(false);
    }
  }
  async function reset() {
    setBusy(true);
    try {
      z.email().parse(email.trim());
      const { error } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        { redirectTo: "shakewell://auth/callback" },
      );
      check(error);
      setMessage("Check your email for the password reset link.");
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Screen>
      <Body muted>DISCOVER WHAT’S POURING</Body>
      <Title>A little mystery.{"\n"}A great night.</Title>
      <Body>
        Signature cocktails and mocktails, made by the people behind your local
        bars.
      </Body>
      <GlassCard>
        <Heading>{register ? "Join ShakeWell" : "Welcome back"}</Heading>
        {register && (
          <>
            <View style={styles.row}>
              <FlavorPill
                label="Drink Explorer"
                selected={role === "explorer"}
                onPress={() => setRole("explorer")}
              />
              <FlavorPill
                label="Bartender"
                selected={role === "bartender"}
                onPress={() => setRole("bartender")}
              />
            </View>
            <Field
              label="Display name"
              value={name}
              onChangeText={setName}
              maxLength={80}
            />
          </>
        )}
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
        />
        <Field
          label="Password · at least 10 characters"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          autoComplete={register ? "new-password" : "current-password"}
        />
        {register && (
          <>
            {termsUrl && (
              <Button
                label="Read Terms"
                secondary
                onPress={() => void Linking.openURL(termsUrl)}
              />
            )}
            {privacyUrl && (
              <Button
                label="Read Privacy Policy"
                secondary
                onPress={() => void Linking.openURL(privacyUrl)}
              />
            )}
            <FlavorPill
              label="I am 21+ and accept the Terms and Privacy Policy"
              selected={accepted}
              onPress={() => setAccepted(!accepted)}
            />
          </>
        )}
        <Button
          label={register ? "Create account" : "Sign in"}
          busy={busy}
          disabled={register && (!accepted || !termsUrl || !privacyUrl)}
          onPress={() => void submit()}
        />
        <Button
          label={register ? "Already have an account?" : "Create an account"}
          secondary
          onPress={() => setRegister(!register)}
        />
        {!register && (
          <Button
            label="Reset password"
            secondary
            onPress={() => void reset()}
          />
        )}
      </GlassCard>
      {message && <Body>{message}</Body>}
      {Boolean(error) && <Failure error={error} />}
      <Button
        label="Browse nearby drinks"
        secondary
        onPress={() => router.push("/(explorer)/discover")}
      />
    </Screen>
  );
}
