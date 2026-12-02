import {
  signToken,
  verifyToken,
} from "../supabase/functions/_shared/tokens.ts";

Deno.env.set(
  "HANDSHAKE_SECRET",
  "a-secure-test-only-key-with-at-least-thirty-two-characters",
);
const payload = () => ({
  nonce: crypto.randomUUID(),
  bartender_id: crypto.randomUUID(),
  venue_id: crypto.randomUUID(),
  lat: 40.7,
  lng: -74,
  iat: Math.floor(Date.now() / 1000),
  exp: Math.floor(Date.now() / 1000) + 60,
});
function assert(value: unknown, message: string) {
  if (!value) throw new Error(message);
}
async function rejects(operation: () => Promise<unknown>) {
  try {
    await operation();
  } catch {
    return;
  }
  throw new Error("Expected rejection");
}
Deno.test("signed token round-trips without changing creator or venue", async () => {
  const input = payload();
  const result = await verifyToken(await signToken(input));
  assert(
    result.nonce === input.nonce && result.venue_id === input.venue_id &&
      result.bartender_id === input.bartender_id,
    "Identity changed",
  );
});
Deno.test("changed signature is rejected", async () => {
  const token = await signToken(payload());
  const [body, signature] = token.split(".");
  await rejects(() =>
    verifyToken(
      `${body}.${signature[0] === "a" ? "b" : "a"}${signature.slice(1)}`,
    )
  );
});
Deno.test("modified venue is rejected", async () => {
  const token = await signToken(payload());
  const [body, signature] = token.split(".");
  const json = JSON.parse(atob(body.replaceAll("-", "+").replaceAll("_", "/")));
  json.venue_id = crypto.randomUUID();
  const changed = btoa(JSON.stringify(json)).replaceAll("+", "-").replaceAll(
    "/",
    "_",
  ).replaceAll("=", "");
  await rejects(() => verifyToken(`${changed}.${signature}`));
});
Deno.test("expired code is rejected", async () => {
  const input = payload();
  input.iat -= 61;
  input.exp -= 61;
  await rejects(async () => verifyToken(await signToken(input)));
});
Deno.test("future issued token is rejected", async () => {
  const input = payload();
  input.iat += 120;
  input.exp += 120;
  await rejects(async () => verifyToken(await signToken(input)));
});
Deno.test("extended validity is rejected", async () => {
  const input = payload();
  input.exp += 300;
  await rejects(async () => verifyToken(await signToken(input)));
});
Deno.test("malformed and oversized tokens are rejected", async () => {
  await rejects(() => verifyToken("broken"));
  await rejects(() => verifyToken("a".repeat(2001) + ".x"));
});
