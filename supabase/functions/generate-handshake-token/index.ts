import {
  checkLocation,
  coordinates,
  db,
  requireBartender,
  serve,
  z,
} from "../_shared/core.ts";
import { signToken } from "../_shared/tokens.ts";
serve(
  z.object({ venue_id: z.uuid(), location: coordinates }).strict(),
  async (input, user) => {
    await requireBartender(user, input.venue_id);
    const venue = await checkLocation(input.location, input.venue_id);
    const now = Math.floor(Date.now() / 1000);
    const payload = {
      nonce: crypto.randomUUID(),
      bartender_id: user,
      venue_id: venue.id,
      lat: venue.latitude,
      lng: venue.longitude,
      iat: now,
      exp: now + 60,
    };
    const { error } = await db().from("handshake_tokens").insert({
      nonce: payload.nonce,
      bartender_id: user,
      venue_id: venue.id,
      expires_at: new Date(payload.exp * 1000).toISOString(),
    });
    if (error) throw error;
    return {
      token: await signToken(payload),
      expires_at: new Date(payload.exp * 1000).toISOString(),
    };
  },
);
