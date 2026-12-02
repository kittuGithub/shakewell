import {
  db,
  enforceModeration,
  env,
  HttpError,
  serve,
  z,
} from "../_shared/core.ts";
serve(
  z.discriminatedUnion("action", [
    z.object({
      action: z.literal("search"),
      query: z.string().trim().min(3).max(200),
    }).strict(),
    z.object({
      action: z.literal("lookup"),
      place_id: z.string().min(5).max(200),
    }).strict(),
    z.object({
      action: z.literal("link"),
      place_id: z.string().min(5).max(200),
      name: z.string().min(1).max(120),
      address: z.string().min(1).max(300),
      hours: z.string().max(1000),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
    }).strict(),
  ]),
  async (input, user) => {
    const { data: profile } = await db().from("profiles").select("role").eq(
      "id",
      user,
    ).single();
    if (profile?.role !== "bartender") {
      throw new HttpError(
        403,
        "Choose a bartender account first",
      );
    }
    if (input.action === "search") {
      const response = await fetch(
        "https://places.googleapis.com/v1/places:searchText",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": env("GOOGLE_PLACES_API_KEY"),
            "X-Goog-FieldMask":
              "places.id,places.displayName,places.formattedAddress,places.googleMapsUri,places.attributions",
          },
          body: JSON.stringify({ textQuery: input.query, pageSize: 5 }),
          signal: AbortSignal.timeout(10000),
        },
      );
      if (!response.ok) {
        throw new HttpError(
          400,
          "Could not search Google Places. Try the venue name and city.",
        );
      }
      return z.object({
        places: z.array(z.object({
          id: z.string(),
          displayName: z.object({ text: z.string() }).optional(),
          formattedAddress: z.string().optional(),
          googleMapsUri: z.string().optional(),
          attributions: z.array(
            z.object({
              provider: z.string().optional(),
              providerUri: z.string().optional(),
            }),
          ).optional(),
        })).default([]),
      }).parse(await response.json());
    }
    const response = await fetch(
      `https://places.googleapis.com/v1/places/${
        encodeURIComponent(input.place_id)
      }`,
      {
        headers: {
          "X-Goog-Api-Key": env("GOOGLE_PLACES_API_KEY"),
          "X-Goog-FieldMask":
            "id,displayName,formattedAddress,location,regularOpeningHours,googleMapsUri,attributions",
        },
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!response.ok) {
      throw new HttpError(
        400,
        "Google could not find this place ID",
      );
    }
    const place = z.object({
      id: z.string(),
      displayName: z.object({ text: z.string() }).optional(),
      formattedAddress: z.string().optional(),
      location: z.object({ latitude: z.number(), longitude: z.number() }),
      regularOpeningHours: z.unknown().optional(),
      googleMapsUri: z.string().optional(),
      attributions: z.array(
        z.object({
          provider: z.string().optional(),
          providerUri: z.string().optional(),
        }),
      ).optional(),
    }).parse(await response.json());
    if (input.action === "lookup") return place;
    // Coordinates here must be measured at the venue, rather than copied from Google.
    if (
      Math.abs(input.latitude - place.location.latitude) > 0.002 ||
      Math.abs(input.longitude - place.location.longitude) > 0.003
    ) throw new HttpError(400, "Your measured location must be at this venue");
    await enforceModeration(`${input.name} ${input.address} ${input.hours}`);
    const { data, error } = await db().rpc("link_venue", {
      p_user: user,
      p_place: place.id,
      p_name: input.name,
      p_address: input.address,
      p_hours: input.hours,
      p_lat: input.latitude,
      p_lng: input.longitude,
    });
    if (error) throw error;
    return { venue_id: data };
  },
);
