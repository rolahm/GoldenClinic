import { getActor } from "@/lib/auth";
import { getLabOrder, updateLabOrder } from "@/server/lab";
import { readBody, respond } from "@/server/lab-http";

/** GET /api/lab-orders/:id — one order with its whole history. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor();
  const { id } = await params;
  const order = await getLabOrder(actor, id);
  return respond(order ? { order } : { error: "not_found" });
}

/**
 * PATCH /api/lab-orders/:id
 * Body: any of { workType, labName, sentAt, expectedAt, notes }.
 * Changes the details of an order; the status has its own endpoint.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor();
  const { id } = await params;
  const body = await readBody(request);
  if (!body) return respond({ error: "invalid" });
  const result = await updateLabOrder(actor, id, {
    workType: body.workType,
    labName: body.labName,
    sentAt: body.sentAt,
    expectedAt: body.expectedAt,
    notes: body.notes,
  });
  if ("error" in result) return respond(result);
  return respond({ order: await getLabOrder(actor, id) });
}
