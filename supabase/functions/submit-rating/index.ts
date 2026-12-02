import { db, enforceModeration, HttpError, serve, z } from "../_shared/core.ts";
serve(
  z.object({
    session_id: z.uuid(),
    drink_id: z.uuid(),
    stars: z.number().int().min(1).max(5),
    flavor_tags: z.array(z.string().max(30)).max(6),
    review: z.string().max(500),
  }).strict(),
  async (input, user) => {
    await enforceModeration(input.review);
    const { data: drink } = await db().from("drinks").select("venue_id").eq(
      "id",
      input.drink_id,
    ).single();
    if (!drink) throw new HttpError(404, "Drink unavailable");
    const { data, error } = await db().from("verified_ratings").insert({
      ...input,
      user_id: user,
      venue_id: drink.venue_id,
    }).select("id").single();
    if (error) throw new HttpError(409, error.message);
    return data;
  },
);
