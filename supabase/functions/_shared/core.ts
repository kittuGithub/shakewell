import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

export { z };
export function env(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing server configuration: ${name}`);
  return value;
}
export const db = () =>
  createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false },
  });
export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
const headers = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-worker-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
export function serve<T>(
  schema: z.ZodType<T>,
  handler: (input: T, userId: string, request: Request) => Promise<unknown>,
  worker = false,
) {
  Deno.serve(async (request) => {
    if (request.method === "OPTIONS") return new Response(null, { headers });
    try {
      if (request.method !== "POST") throw new HttpError(405, "POST required");
      if (Number(request.headers.get("content-length") ?? 0) > 16000) {
        throw new HttpError(413, "Request too large");
      }
      let userId = "";
      if (worker) {
        if (
          !constantEqual(
            request.headers.get("x-worker-secret") ?? "",
            env("WORKER_SECRET"),
          )
        ) throw new HttpError(401, "Unauthorized worker");
      } else {
        const token = request.headers.get("authorization")?.replace(
          /^Bearer /i,
          "",
        );
        if (!token) throw new HttpError(401, "Sign in required");
        const { data, error } = await db().auth.getUser(token);
        if (error || !data.user) throw new HttpError(401, "Session expired");
        userId = data.user.id;
        const { data: allowed, error: limitError } = await db().rpc(
          "consume_rate_limit",
          {
            p_user: userId,
            p_action: new URL(request.url).pathname,
            p_limit: 30,
            p_seconds: 60,
          },
        );
        if (limitError) throw limitError;
        if (!allowed) {
          throw new HttpError(429, "Please wait a minute before trying again");
        }
      }
      const raw = await request.text();
      if (raw.length > 16000) throw new HttpError(413, "Request too large");
      const input = schema.parse(JSON.parse(raw));
      return new Response(
        JSON.stringify(await handler(input, userId, request)),
        { headers },
      );
    } catch (error) {
      const status = error instanceof HttpError
        ? error.status
        : error instanceof z.ZodError || error instanceof SyntaxError
        ? 400
        : 500;
      const message = error instanceof HttpError
        ? error.message
        : status === 400
        ? "Please check the supplied fields"
        : "Request failed. Please retry.";
      if (status === 500) console.error(error);
      return new Response(
        JSON.stringify({ error: { message, code: status } }),
        { status, headers },
      );
    }
  });
}
export function constantEqual(a: string, b: string) {
  const left = new TextEncoder().encode(a), right = new TextEncoder().encode(b);
  let difference = left.length ^ right.length;
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    difference |= (left[i] ?? 0) ^ (right[i] ?? 0);
  }
  return difference === 0;
}
export const coordinates = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(50),
  timestamp: z.number().int(),
}).strict();
export async function checkLocation(
  location: z.infer<typeof coordinates>,
  venueId: string,
) {
  if (Math.abs(Date.now() - location.timestamp) > 30000) {
    throw new HttpError(400, "Take a fresh location reading");
  }
  const { data, error } = await db().rpc("get_venue", { p_id: venueId });
  if (error || !data) throw new HttpError(404, "Venue not found");
  const radians = Math.PI / 180;
  const latitudeDifference = (location.latitude - data.latitude) * radians;
  const longitudeDelta = ((location.longitude - data.longitude + 540) % 360) -
    180;
  const longitudeDifference = longitudeDelta * radians;
  if (
    Math.abs(location.latitude - data.latitude) > 0.002 ||
    Math.abs(longitudeDelta) *
          Math.cos(data.latitude * radians) > 0.002
  ) throw new HttpError(403, "Move closer to the venue");
  const h = Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(location.latitude * radians) * Math.cos(data.latitude * radians) *
      Math.sin(longitudeDifference / 2) ** 2;
  if (
    6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h))) > 100
  ) throw new HttpError(403, "You must be within 100 meters of the venue");
  return data as {
    id: string;
    latitude: number;
    longitude: number;
    name: string;
  };
}
export async function requireBartender(user: string, venue: string) {
  const { data, error } = await db().from("bartender_venues").select("venue_id")
    .eq("bartender_id", user).eq("venue_id", venue).maybeSingle();
  if (error || !data) {
    throw new HttpError(403, "Link this venue to your bartender profile first");
  }
}
export function moderate(text: string) {
  if (/(?:https?:\/\/|\b(?:kill yourself|nigger|faggot)\b)/i.test(text)) {
    throw new HttpError(400, "Please revise this content");
  }
}
export async function enforceModeration(text: string, imageUrl?: string) {
  moderate(text);
  const endpoint = Deno.env.get("MODERATION_URL");
  const key = Deno.env.get("MODERATION_API_KEY");
  if (!endpoint || !key) {
    if (Deno.env.get("REQUIRE_EXTERNAL_MODERATION") !== "false") {
      throw new HttpError(503, "Content review is temporarily unavailable");
    }
    return;
  }
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      input: imageUrl
        ? [{ type: "text", text }, {
          type: "image_url",
          image_url: { url: imageUrl },
        }]
        : text,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    throw new HttpError(503, "Content review is temporarily unavailable");
  }
  const result = z.object({
    results: z.array(z.object({ flagged: z.boolean() })).min(1),
  }).parse(await response.json());
  if (result.results.some((item) => item.flagged)) {
    throw new HttpError(400, "Please revise this content");
  }
}
