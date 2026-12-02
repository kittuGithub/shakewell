import { db, serve, z } from "../_shared/core.ts";
serve(z.object({}).strict(), async (_, user) => {
  const client = db();
  // Remove storage first so an interrupted request can safely be retried.
  for (const bucket of ["drink-photos", "drink-uploads"]) {
    for (;;) {
      const { data, error } = await client.storage.from(bucket).list(
        user,
        { limit: 100 },
      );
      if (error) throw error;
      if (!data?.length) break;
      const { error: removeError } = await client.storage.from(bucket)
        .remove(data.map((file) => `${user}/${file.name}`));
      if (removeError) throw removeError;
    }
  }
  const { error } = await client.auth.admin.deleteUser(user);
  if (error) throw error;
  return { ok: true };
});
