import { env, HttpError, z } from "./core.ts";
const payloadSchema = z.object({
  nonce: z.uuid(),
  bartender_id: z.uuid(),
  venue_id: z.uuid(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  iat: z.number().int(),
  exp: z.number().int(),
}).strict();
export type TokenPayload = z.infer<typeof payloadSchema>;
function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll(
    "/",
    "_",
  ).replaceAll("=", "");
}
function decode(value: string) {
  return Uint8Array.from(
    atob(
      value.replaceAll("-", "+").replaceAll("_", "/") +
        "=".repeat((4 - value.length % 4) % 4),
    ),
    (c) => c.charCodeAt(0),
  );
}
async function key() {
  const secret = env("HANDSHAKE_SECRET");
  if (secret.length < 32) {
    throw new Error("HANDSHAKE_SECRET must contain at least 32 characters");
  }
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}
export async function signToken(payload: TokenPayload) {
  const encoded = encode(
    new TextEncoder().encode(JSON.stringify(payloadSchema.parse(payload))),
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    await key(),
    new TextEncoder().encode(encoded),
  );
  return `${encoded}.${encode(new Uint8Array(signature))}`;
}
export async function verifyToken(token: string) {
  try {
    const parts = token.split(".");
    if (parts.length !== 2 || token.length > 2000) throw new Error("Format");
    const [encoded, signature] = parts;
    if (
      !await crypto.subtle.verify(
        "HMAC",
        await key(),
        decode(signature),
        new TextEncoder().encode(encoded),
      )
    ) throw new Error("Signature");
    const payload = payloadSchema.parse(
      JSON.parse(new TextDecoder().decode(decode(encoded))),
    );
    const now = Math.floor(Date.now() / 1000);
    if (
      payload.exp <= now || payload.iat > now + 3 ||
      payload.exp - payload.iat !== 60
    ) throw new Error("Expired");
    return payload;
  } catch {
    throw new HttpError(
      403,
      "Invalid or expired code. Ask the bartender for a fresh code.",
    );
  }
}
