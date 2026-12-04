import { getActor } from "@/lib/auth";
import { respond } from "@/server/lab-http";
import { countUnreadNotifications, listNotifications } from "@/server/notifications";

/** GET /api/notifications?unread=1 — the caller's own notifications, newest first, and how many are unread. */
export async function GET(request: Request) {
  const actor = await getActor();
  const unreadOnly = new URL(request.url).searchParams.get("unread") === "1";
  const [notifications, unread] = await Promise.all([
    listNotifications(actor, { unreadOnly }),
    countUnreadNotifications(actor),
  ]);
  return respond({ notifications, unread });
}
