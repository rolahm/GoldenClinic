import { getActor } from "@/lib/auth";
import { getLabOrder, setLabOrderStatus } from "@/server/lab";
import { readBody, respond } from "@/server/lab-http";

/**
 * POST /api/lab-orders/:id/status
 * Body: { status, note? }
 * Moves the order to another status. The change is added to its history,
 * notifies whoever it concerns, and calls `notifyLabEvent`.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor();
  const { id } = await params;
  const body = await readBody(request);
  if (!body) return respond({ error: "invalid" });
  const result = await setLabOrderStatus(actor, id, body.status ?? "", body.note ?? "");
  if ("error" in result) return respond(result);
  return respond({ order: await getLabOrder(actor, id) });
}
