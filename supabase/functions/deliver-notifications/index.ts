import { db, env, HttpError, serve, z } from "../_shared/core.ts";
const ticketSchema = z.object({
  status: z.enum(["ok", "error"]),
  id: z.string().optional(),
  message: z.string().optional(),
  details: z.object({ error: z.string().optional() }).optional(),
});
serve(z.object({}).strict(), async () => {
  const client = db();
  const authorization = Deno.env.get("EXPO_ACCESS_TOKEN");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (authorization) headers.Authorization = `Bearer ${authorization}`;
  // Check delivery receipts from earlier runs before sending the next batch.
  const { data: sent } = await client.from("push_outbox").select(
    "id,ticket_id,user_id,push_token",
  ).eq("status", "sent").eq("receipt_checked", false).not(
    "ticket_id",
    "is",
    null,
  ).limit(100);
  if (sent?.length) {
    const response = await fetch(
      "https://exp.host/--/api/v2/push/getReceipts",
      {
        method: "POST",
        headers,
        body: JSON.stringify({ ids: sent.map((row) => row.ticket_id) }),
        signal: AbortSignal.timeout(10000),
      },
    );
    if (response.ok) {
      const body = z.object({ data: z.record(z.string(), ticketSchema) }).parse(
        await response.json(),
      );
      for (const row of sent) {
        const receipt = body.data[row.ticket_id];
        if (!receipt) continue;
        await client.from("push_outbox").update({
          receipt_checked: true,
          error: receipt.message ?? null,
        }).eq("id", row.id);
        if (receipt.details?.error === "DeviceNotRegistered") {
          await client.from("notification_preferences").update({
            opted_in: false,
            push_token: null,
            location: null,
          }).eq("user_id", row.user_id).eq("push_token", row.push_token);
        }
      }
    }
  }
  const { data: batch, error } = await client.rpc("claim_push_batch");
  if (error) throw error;
  if (!batch?.length) return { sent: 0 };
  try {
    const messages = [];
    for (const row of batch) {
      const { data: drop } = await client.from("nightly_drops").select(
        "servings,venue_id,expires_at,drinks(name),venues(name)",
      ).eq("id", row.drop_id).single();
      if (!drop) throw new Error("Drop missing");
      const drink = drop.drinks as unknown as { name: string };
      const venue = drop.venues as unknown as { name: string };
      messages.push({
        to: row.push_token,
        title: `Tonight at ${venue.name}`,
        body: `${drop.servings} servings of ${drink.name}. Available until ${
          new Date(drop.expires_at).toISOString().slice(11, 16)
        } UTC, while supplies last.`,
        data: { venue_id: drop.venue_id },
        ttl: Math.max(
          0,
          Math.floor((Date.parse(drop.expires_at) - Date.now()) / 1000),
        ),
      });
    }
    const response = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers,
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new HttpError(503, "Push provider unavailable");
    const body = z.object({ data: z.array(ticketSchema) }).parse(
      await response.json(),
    );
    if (body.data.length !== batch.length) {
      throw new Error("Push ticket count mismatch");
    }
    for (let i = 0; i < batch.length; i++) {
      const ticket = body.data[i], row = batch[i];
      const retry = ticket.details?.error === "MessageRateExceeded";
      const { error: updateError } = await client.from("push_outbox").update({
        status: ticket.status === "ok" ? "sent" : retry ? "pending" : "failed",
        ticket_id: ticket.id ?? null,
        error: ticket.message ?? null,
        lease_until: null,
      }).eq("id", row.id);
      if (updateError) throw updateError;
      if (ticket.details?.error === "DeviceNotRegistered") {
        await client.from("notification_preferences").update({
          opted_in: false,
          push_token: null,
          location: null,
        }).eq("user_id", row.user_id).eq("push_token", row.push_token);
      }
    }
    return { sent: batch.length };
  } catch (error) {
    await client.from("push_outbox").update({
      status: "pending",
      lease_until: null,
    }).in("id", batch.map((row: { id: string }) => row.id)).eq(
      "status",
      "processing",
    );
    throw error;
  }
}, true);
