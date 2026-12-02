import {
  db,
  enforceModeration,
  HttpError,
  requireBartender,
  serve,
  z,
} from "../_shared/core.ts";
const fields = {
  venue_id: z.uuid(),
  name: z.string().trim().min(2).max(100),
  photo_path: z.string().max(200),
  type: z.enum(["cocktail", "mocktail"]),
  flavor_tags: z.array(
    z.enum([
      "Smoky",
      "Citrusy",
      "Herbal",
      "Sweet",
      "Spicy",
      "Bitter",
      "Fruity",
      "Zero-Proof",
    ]),
  ).min(1).max(6),
  glassware: z.string().max(80),
  teaser: z.string().min(1).max(300),
  price_cents: z.number().int().min(0).max(100000),
};
serve(
  z.discriminatedUnion("action", [
    z.object({ action: z.literal("create"), ...fields }).strict(),
    z.object({
      action: z.literal("stock"),
      id: z.uuid(),
      in_stock: z.boolean(),
    }).strict(),
    z.object({ action: z.literal("delete"), id: z.uuid() }).strict(),
  ]),
  async (input, user) => {
    if (input.action === "stock" || input.action === "delete") {
      const { data: existing } = await db().from("drinks").select(
        "venue_id,photo_path",
      ).eq("id", input.id).eq("bartender_id", user).single();
      if (!existing) {
        throw new HttpError(403, "Drink belongs to another creator");
      }
      await requireBartender(user, existing.venue_id);
      const query = input.action === "stock"
        ? db().from("drinks").update({ in_stock: input.in_stock })
        : db().from("drinks").delete();
      const { error } = await query.eq("id", input.id).eq("bartender_id", user);
      if (error) throw error;
      if (input.action === "delete") {
        await db().storage.from("drink-photos")
          .remove([existing.photo_path]);
      }
      return { ok: true };
    }
    await requireBartender(user, input.venue_id);
    if (
      !input.photo_path.startsWith(`${user}/`) ||
      !/^[\w-]+\/[\w-]+\.jpg$/.test(input.photo_path)
    ) throw new HttpError(400, "Upload your own drink photo");
    const { data: files, error: photoError } = await db().storage.from(
      "drink-uploads",
    ).list(user, { search: input.photo_path.split("/")[1] });
    if (
      photoError ||
      !files?.some((file) => `${user}/${file.name}` === input.photo_path)
    ) throw new HttpError(400, "Photo upload missing");
    const storage = db().storage;
    const { data: signed, error: signError } = await storage.from(
      "drink-uploads",
    ).createSignedUrl(input.photo_path, 120);
    if (signError || !signed) {
      throw new HttpError(400, "Could not read your photo");
    }
    await enforceModeration(
      `${input.name} ${input.teaser} ${input.glassware}`,
      signed.signedUrl,
    );
    const { data: image, error: downloadError } = await storage.from(
      "drink-uploads",
    ).download(input.photo_path);
    if (downloadError || !image) throw new HttpError(400, "Photo unavailable");
    const bytes = new Uint8Array(await image.arrayBuffer());
    if (bytes.length > 5242880 || bytes[0] !== 255 || bytes[1] !== 216) {
      throw new HttpError(400, "Upload a JPEG photo under 5 MB");
    }
    const { error: uploadError } = await storage.from("drink-photos").upload(
      input.photo_path,
      bytes,
      { contentType: "image/jpeg", upsert: false },
    );
    if (uploadError) throw uploadError;
    const { action, ...drink } = input;
    const { data, error } = await db().from("drinks").insert({
      ...drink,
      bartender_id: user,
    }).select("id").single();
    if (error) {
      await storage.from("drink-photos").remove([input.photo_path]);
      throw error;
    }
    await storage.from("drink-uploads").remove([input.photo_path]);
    return data;
  },
);
