import { getActor } from "@/lib/auth";
import { getLabOrder } from "@/server/lab";
import { respond } from "@/server/lab-http";

/** GET /api/lab-orders/:id/events — the history of one order, oldest first. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor();
  const { id } = await params;
  const order = await getLabOrder(actor, id);
  return respond(order ? { events: order.events } : { error: "not_found" });
}
