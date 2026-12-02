import { z } from "zod";
export const uuid = z.uuid();
export const profileSchema = z.object({
  id: uuid,
  display_name: z.string(),
  role: z.enum(["explorer", "bartender"]),
  bio: z.string(),
});
export const drinkSchema = z.object({
  id: uuid,
  venue_id: uuid,
  bartender_id: uuid,
  name: z.string(),
  photo_path: z.string(),
  type: z.enum(["cocktail", "mocktail"]),
  flavor_tags: z.array(z.string()),
  glassware: z.string(),
  teaser: z.string(),
  price_cents: z.number().int(),
  currency: z.literal("USD"),
  in_stock: z.boolean(),
  average_rating: z.coerce.number(),
  rating_count: z.number().int(),
});
export const venueSchema = z.object({
  id: uuid,
  name: z.string(),
  address: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  google_place_id: z.string().optional(),
  hours: z.string().optional(),
});
export const nearbySchema = venueSchema.extend({
  distance_meters: z.number(),
  drinks: z.array(drinkSchema),
  vibe: z.string().nullable(),
});
export const ratingSchema = z.object({
  id: uuid,
  user_id: uuid,
  drink_id: uuid,
  stars: z.number(),
  review: z.string(),
  flavor_tags: z.array(z.string()),
  created_at: z.string(),
});
export const sessionSchema = z.object({
  verified_session_id: uuid,
  bartender_id: uuid,
  venue_id: uuid,
  expires_at: z.string(),
});
export const stampSchema = z.object({
  id: uuid,
  venue_id: uuid,
  created_at: z.string(),
  venues: z.object({ name: z.string() }).nullable(),
});
export const badgeSchema = z.object({ badge: z.string() });
export type Drink = z.infer<typeof drinkSchema>;
export type Venue = z.infer<typeof venueSchema>;
export type NearbyVenue = z.infer<typeof nearbySchema>;
export type Profile = z.infer<typeof profileSchema>;
export type VerifiedSession = z.infer<typeof sessionSchema>;
