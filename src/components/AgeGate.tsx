import { useEffect, useState } from "react";
import * as SecureStore from "expo-secure-store";
import { Body, Button, Failure, Screen, Skeleton, Title } from "./ui";

export function AgeGate({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<
    "loading" | "ask" | "accepted" | "underage"
  >("loading");
  const [error, setError] = useState<unknown>();
  useEffect(() => {
    SecureStore.getItemAsync("shakewell-adult-confirmed").then((value) =>
      setStatus(value === "yes" ? "accepted" : "ask")
    ).catch((error) => {
      setError(error);
      setStatus("ask");
    });
  }, []);
  if (status === "accepted") return <>{children}</>;
  if (status === "loading") {
    return (
      <Screen>
        <Skeleton />
      </Screen>
    );
  }
  return (
    <Screen>
      <Title>A place for grown-up nights.</Title>
      <Body>
        ShakeWell includes alcohol-related content and is intended for adults
        aged 21 and over.
      </Body>
      {status === "underage"
        ? <Body>Come back when you meet the age requirement.</Body>
        : (
          <>
            <Button
              label="I am 21 or older"
              onPress={() =>
                void SecureStore.setItemAsync(
                  "shakewell-adult-confirmed",
                  "yes",
                ).then(() => setStatus("accepted")).catch(setError)}
            />
            <Button
              label="I am under 21"
              secondary
              onPress={() => setStatus("underage")}
            />
          </>
        )}
      {Boolean(error) && <Failure error={error} />}
    </Screen>
  );
}
