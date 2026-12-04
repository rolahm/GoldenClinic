import { getActor } from "@/lib/auth";
import { canSeeLab, isLabStatus } from "@/lib/lab";
import { createLabOrder, getLabOrder, listLabOrders, type LabOrderFilter } from "@/server/lab";
import { readBody, respond } from "@/server/lab-http";

const GROUPS = ["open", "ready", "closed"] as const;

/**
 * GET /api/lab-orders?status=&patientId=&clinicId=
 * Lab orders the caller may see. `status` is one status, or `open`, `ready` or `closed`.
 */
export async function GET(request: Request) {
  const actor = await getActor();
  if (!canSeeLab(actor)) return respond({ error: "forbidden" });
  const query = new URL(request.url).searchParams;
  const status = query.get("status") ?? "";
  const group = GROUPS.find((item) => item === status);
  if (status && !group && !isLabStatus(status)) return respond({ error: "invalid" });
  const filter: LabOrderFilter = {
    status: group ?? (isLabStatus(status) ? status : undefined),
    patientId: query.get("patientId") || undefined,
    clinicId: query.get("clinicId") || undefined,
  };
  return respond({ orders: await listLabOrders(actor, filter) });
}

/**
 * POST /api/lab-orders
 * Body: { patientId, clinicianMembershipId, workType, labName, clinicId?, sentAt?, expectedAt?, notes? }
 * Opens an order with the status `new`.
 */
export async function POST(request: Request) {
  const actor = await getActor();
  const body = await readBody(request);
  if (!body) return respond({ error: "invalid" });
  const result = await createLabOrder(actor, {
    patientId: body.patientId ?? "",
    clinicianMembershipId: body.clinicianMembershipId ?? "",
    clinicId: body.clinicId || undefined,
    workType: body.workType ?? "",
    labName: body.labName ?? "",
    sentAt: body.sentAt,
    expectedAt: body.expectedAt,
    notes: body.notes,
  });
  if ("error" in result) return respond(result);
  return respond({ order: await getLabOrder(actor, result.id) }, true);
}
