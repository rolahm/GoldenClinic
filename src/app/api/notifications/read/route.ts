import { getActor } from "@/lib/auth";
import { respond } from "@/server/lab-http";
import { countUnreadNotifications, markNotificationsRead } from "@/server/notifications";

/**
 * POST /api/notifications/read
 * Body: { ids?: string[] } — marks those notifications as seen, or all of the caller's when `ids` is left out.
 */
export async function POST(request: Request) {
  const actor = await getActor();
  let ids: string[] | undefined;
  try {
    const body: unknown = await request.json();
    const sent = typeof body === "object" && body !== null && "ids" in body ? body.ids : undefined;
    if (sent !== undefined) {
      if (!Array.isArray(sent) || sent.some((id) => typeof id !== "string")) return respond({ error: "invalid" });
      ids = sent;
    }
  } catch {
    // No body: mark everything.
  }
  await markNotificationsRead(actor, ids);
  return respond({ unread: await countUnreadNotifications(actor) });
}
