import {
  checkLocation,
  coordinates,
  db,
  HttpError,
  serve,
  z,
} from "../_shared/core.ts";
serve(
  z.object({
    drink_id: z.uuid(),
    servings: z.number().int().min(1).max(1000),
    minutes: z.number().int().min(15).max(120),
    location: coordinates,
  }).strict(),
  async (input, user) => {
    const { data: drink } = await db().from("drinks").select("venue_id").eq(
      "id",
      input.drink_id,
    ).eq("bartender_id", user).single();
    if (!drink) throw new HttpError(403, "Select your own active drink");
    await checkLocation(input.location, drink.venue_id);
    const { data, error } = await db().rpc("create_drop", {
      p_user: user,
      p_drink: input.drink_id,
      p_servings: input.servings,
      p_minutes: input.minutes,
    });
    if (error) throw new HttpError(409, error.message);
    return { id: data };
  },
);
