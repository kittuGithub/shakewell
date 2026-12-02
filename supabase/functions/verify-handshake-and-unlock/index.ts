import {
  checkLocation,
  coordinates,
  db,
  HttpError,
  serve,
  z,
} from "../_shared/core.ts";
import { verifyToken } from "../_shared/tokens.ts";
serve(
  z.object({
    token: z.string().max(2000),
    venue_id: z.uuid(),
    bartender_id: z.uuid().optional(),
    location: coordinates,
  }).strict(),
  async (input, user) => {
    const payload = await verifyToken(input.token);
    if (input.bartender_id && payload.bartender_id !== input.bartender_id) {
      throw new HttpError(
        403,
        "Ask the creator of this drink for their check-in code",
      );
    }
    if (payload.venue_id !== input.venue_id) {
      throw new HttpError(
        403,
        "This code belongs to a different venue",
      );
    }
    const venue = await checkLocation(input.location, payload.venue_id);
    if (
      Math.abs(venue.latitude - payload.lat) > 0.00001 ||
      Math.abs(venue.longitude - payload.lng) > 0.00001
    ) throw new HttpError(403, "Venue changed. Request a fresh code");
    const { data: stored } = await db().from("handshake_tokens").select(
      "bartender_id,venue_id",
    ).eq("nonce", payload.nonce).single();
    if (
      !stored || stored.bartender_id !== payload.bartender_id ||
      stored.venue_id !== payload.venue_id
    ) throw new HttpError(403, "Code revoked");
    const { data, error } = await db().rpc("complete_handshake", {
      p_user: user,
      p_nonce: payload.nonce,
    });
    if (error) throw new HttpError(409, error.message);
    return data;
  },
);
