import { z } from "zod";
import { supabase } from "./supabase";
import {
  badgeSchema,
  drinkSchema,
  nearbySchema,
  profileSchema,
  ratingSchema,
  sessionSchema,
  stampSchema,
  venueSchema,
} from "./schemas";

export class ApiError extends Error {
  constructor(message: string, public status = 0) {
    super(message);
  }
}
export function check(error: { message: string } | null) {
  if (error) throw new ApiError(error.message);
}
export async function edge<I, O>(
  name: string,
  input: I,
  inputSchema: z.ZodType<I>,
  outputSchema: z.ZodType<O>,
): Promise<O> {
  const body = JSON.stringify(inputSchema.parse(input));
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new ApiError("Sign in to continue", 401);
  const request = (token: string) =>
    fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/${name}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "",
        "Content-Type": "application/json",
      },
      body,
      signal: AbortSignal.timeout(20000),
    });
  let response: Response;
  try {
    response = await request(session.access_token);
    if (response.status === 401) {
      const { data, error } = await supabase.auth.refreshSession();
      check(error);
      if (!data.session) throw new ApiError("Please sign in again", 401);
      response = await request(data.session.access_token);
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      "Unable to connect. Check your connection and try again.",
    );
  }
  const payload = await response.json();
  if (!response.ok) {
    const parsed = z.object({ error: z.object({ message: z.string() }) })
      .safeParse(payload);
    throw new ApiError(
      parsed.success ? parsed.data.error.message : "Request failed",
      response.status,
    );
  }
  return outputSchema.parse(payload);
}
const locationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(50),
  timestamp: z.number(),
});
export type LocationFix = z.infer<typeof locationSchema>;
export const api = {
  async profile(id: string) {
    const { data, error } = await supabase.from("profiles").select("*").eq(
      "id",
      z.uuid().parse(id),
    ).single();
    check(error);
    return profileSchema.parse(data);
  },
  async nearby(
    latitude: number,
    longitude: number,
    radius: number,
    type: string | null,
  ) {
    const input = z.object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      radius_meters: z.number().min(100).max(50000),
      filter_type: z.enum(["cocktail", "mocktail"]).nullable(),
    }).parse({
      lat: latitude,
      lng: longitude,
      radius_meters: radius,
      filter_type: type,
    });
    const { data, error } = await supabase.rpc(
      "get_nearby_venues_with_drinks",
      input,
    );
    check(error);
    return z.array(nearbySchema).parse(data);
  },
  async venue(id: string) {
    const { data, error } = await supabase.rpc("get_venue", {
      p_id: z.uuid().parse(id),
    });
    check(error);
    return venueSchema.parse(data);
  },
  async drinks(venue: string) {
    const { data, error } = await supabase.from("drinks").select("*").eq(
      "venue_id",
      z.uuid().parse(venue),
    ).order("created_at", { ascending: false });
    check(error);
    return z.array(drinkSchema).parse(data);
  },
  async myDrinks(user: string) {
    const { data, error } = await supabase.from("drinks").select("*").eq(
      "bartender_id",
      z.uuid().parse(user),
    ).order("created_at", { ascending: false });
    check(error);
    return z.array(drinkSchema).parse(data);
  },
  async links(user: string) {
    const { data, error } = await supabase.from("bartender_venues").select(
      "venue_id,affiliation,venues(name)",
    ).eq("bartender_id", z.uuid().parse(user));
    check(error);
    return z.array(
      z.object({
        venue_id: z.uuid(),
        affiliation: z.string(),
        venues: z.object({ name: z.string() }).nullable(),
      }),
    ).parse(data);
  },
  async ratings(venue: string) {
    const { data, error } = await supabase.from("verified_ratings").select("*")
      .eq("venue_id", z.uuid().parse(venue)).order("created_at", {
        ascending: false,
      }).limit(30);
    check(error);
    return z.array(ratingSchema).parse(data);
  },
  async stamps() {
    const { data, error } = await supabase.from("passport_stamps").select(
      "id,venue_id,created_at,venues(name)",
    ).order("created_at", { ascending: false });
    check(error);
    return z.array(stampSchema).parse(data);
  },
  async badges() {
    const { data, error } = await supabase.from("user_badges").select("badge");
    check(error);
    return z.array(badgeSchema).parse(data);
  },
  generate(venue_id: string, location: LocationFix) {
    return edge(
      "generate-handshake-token",
      { venue_id, location },
      z.object({ venue_id: z.uuid(), location: locationSchema }),
      z.object({ token: z.string(), expires_at: z.string() }),
    );
  },
  verify(
    token: string,
    venue_id: string,
    location: LocationFix,
    bartender_id?: string,
  ) {
    return edge(
      "verify-handshake-and-unlock",
      { token, venue_id, location, bartender_id },
      z.object({
        token: z.string().max(2000),
        venue_id: z.uuid(),
        location: locationSchema,
        bartender_id: z.uuid().optional(),
      }),
      sessionSchema,
    );
  },
  rate(
    input: {
      session_id: string;
      drink_id: string;
      stars: number;
      flavor_tags: string[];
      review: string;
    },
  ) {
    return edge(
      "submit-rating",
      input,
      z.object({
        session_id: z.uuid(),
        drink_id: z.uuid(),
        stars: z.number().int().min(1).max(5),
        flavor_tags: z.array(z.string().max(30)).max(6),
        review: z.string().max(500),
      }),
      z.object({ id: z.uuid() }),
    );
  },
  stock(id: string, in_stock: boolean) {
    return edge(
      "publish-drink",
      { action: "stock" as const, id, in_stock },
      z.object({
        action: z.literal("stock"),
        id: z.uuid(),
        in_stock: z.boolean(),
      }),
      z.object({ ok: z.boolean() }),
    );
  },
  removeDrink(id: string) {
    return edge(
      "publish-drink",
      { action: "delete" as const, id },
      z.object({ action: z.literal("delete"), id: z.uuid() }),
      z.object({ ok: z.boolean() }),
    );
  },
  drop(
    drink_id: string,
    servings: number,
    minutes: number,
    location: LocationFix,
  ) {
    return edge(
      "dispatch-nightly-drop",
      { drink_id, servings, minutes, location },
      z.object({
        drink_id: z.uuid(),
        servings: z.number().int().min(1).max(1000),
        minutes: z.number().int().min(15).max(120),
        location: locationSchema,
      }),
      z.object({ id: z.uuid() }),
    );
  },
};
