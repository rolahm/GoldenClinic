import "server-only";

import { and, asc, desc, eq, inArray, max } from "drizzle-orm";
import { getDb } from "@/db";
import { clinics, labOrderEvents, labOrders, memberships, notifications, patients, users } from "@/db/schema";
import type { Actor } from "@/lib/auth";
import {
  canCreateLabOrder,
  canSeeLab,
  canUpdateLab,
  isLabStatus,
  isLabWorkType,
  LAB_CLOSED,
  LAB_READY,
  labOrderCode,
  seesAllLabOrders,
  type LabStatus,
  type LabWorkType,
} from "@/lib/lab";
import { isDay, todayInZone } from "@/lib/time";
import { fail, type ErrorCode } from "@/server/action-state";
import { listClinicians } from "@/server/appointments";
import { notifyLabEvent } from "@/server/lab-notify";
import { accessPatient, listPatients } from "@/server/patients";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type LabOrderFilter = {
  /** One status, or a group: `open` not finished, `ready` back from the lab, `closed` finished. */
  status?: LabStatus | "open" | "ready" | "closed";
  patientId?: string;
  clinicId?: string;
};

const orderColumns = {
  id: labOrders.id,
  orderNumber: labOrders.orderNumber,
  patientId: labOrders.patientId,
  patientName: patients.fullName,
  patientPhone: patients.phone,
  clinicId: labOrders.clinicId,
  clinicName: clinics.name,
  clinicianMembershipId: labOrders.clinicianMembershipId,
  clinicianUserId: users.id,
  clinicianName: users.name,
  workType: labOrders.workType,
  labName: labOrders.labName,
  sentAt: labOrders.sentAt,
  expectedAt: labOrders.expectedAt,
  status: labOrders.status,
  notes: labOrders.notes,
  createdAt: labOrders.createdAt,
  updatedAt: labOrders.updatedAt,
};

/** Orders the actor may see: their branches, and for a dentist only their own patients' orders. */
function visibleTo(actor: Actor) {
  return and(
    eq(labOrders.organizationId, actor.organizationId),
    inArray(
      labOrders.clinicId,
      actor.clinics.map((clinic) => clinic.id),
    ),
    seesAllLabOrders(actor) ? undefined : eq(labOrders.clinicianMembershipId, actor.membershipId),
  );
}

/** Lab orders the actor may see, newest first. */
export async function listLabOrders(actor: Actor, filter: LabOrderFilter = {}) {
  if (!canSeeLab(actor)) return [];
  if ([filter.patientId, filter.clinicId].some((id) => id && !UUID.test(id))) return [];
  const db = await getDb();
  const rows = await db
    .select(orderColumns)
    .from(labOrders)
    .innerJoin(patients, eq(patients.id, labOrders.patientId))
    .innerJoin(clinics, eq(clinics.id, labOrders.clinicId))
    .innerJoin(memberships, eq(memberships.id, labOrders.clinicianMembershipId))
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(
      and(
        visibleTo(actor),
        filter.patientId ? eq(labOrders.patientId, filter.patientId) : undefined,
        filter.clinicId ? eq(labOrders.clinicId, filter.clinicId) : undefined,
      ),
    )
    .orderBy(desc(labOrders.orderNumber));
  const wanted = filter.status;
  const orders = rows.filter((row) => {
    if (!wanted) return true;
    if (wanted === "open") return !LAB_CLOSED.includes(row.status);
    if (wanted === "closed") return LAB_CLOSED.includes(row.status);
    if (wanted === "ready") return LAB_READY.includes(row.status);
    return row.status === wanted;
  });
  return orders.map((order) => ({ ...order, code: labOrderCode(order.orderNumber) }));
}

/** The whole history of one order, oldest first. */
async function eventsOf(labOrderId: string) {
  const db = await getDb();
  const rows = await db
    .select({
      id: labOrderEvents.id,
      fromStatus: labOrderEvents.fromStatus,
      toStatus: labOrderEvents.toStatus,
      note: labOrderEvents.note,
      changedBy: labOrderEvents.changedBy,
      changedByName: users.name,
      createdAt: labOrderEvents.createdAt,
    })
    .from(labOrderEvents)
    .leftJoin(users, eq(users.id, labOrderEvents.changedBy))
    .where(eq(labOrderEvents.labOrderId, labOrderId))
    .orderBy(asc(labOrderEvents.createdAt));
  return rows.map((row) => ({
    ...row,
    fromStatus: isLabStatus(row.fromStatus) ? row.fromStatus : null,
    toStatus: row.toStatus as LabStatus,
  }));
}

/** One order with its history, or null when it does not exist or is not the actor's to see. */
export async function getLabOrder(actor: Actor, id: string) {
  if (!canSeeLab(actor) || !UUID.test(id)) return null;
  const db = await getDb();
  const rows = await db
    .select(orderColumns)
    .from(labOrders)
    .innerJoin(patients, eq(patients.id, labOrders.patientId))
    .innerJoin(clinics, eq(clinics.id, labOrders.clinicId))
    .innerJoin(memberships, eq(memberships.id, labOrders.clinicianMembershipId))
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(labOrders.id, id), visibleTo(actor)))
    .limit(1);
  const order = rows[0];
  if (!order) return null;
  return { ...order, code: labOrderCode(order.orderNumber), events: await eventsOf(order.id) };
}

export type LabOrder = NonNullable<Awaited<ReturnType<typeof getLabOrder>>>;

/** Dentists an order can be for, in the branches the actor works in. */
export async function listLabDoctors(actor: Actor) {
  const people = await listClinicians(actor);
  const allowed = new Set(actor.clinics.map((clinic) => clinic.id));
  const doctors = new Map<string, { membershipId: string; name: string; title: string; clinicIds: string[] }>();
  for (const person of people) {
    if (!person.treats.includes("dental") || !allowed.has(person.clinicId)) continue;
    if (!seesAllLabOrders(actor) && person.membershipId !== actor.membershipId) continue;
    const known = doctors.get(person.membershipId);
    if (known) known.clinicIds.push(person.clinicId);
    else {
      doctors.set(person.membershipId, {
        membershipId: person.membershipId,
        name: person.name,
        title: person.title,
        clinicIds: [person.clinicId],
      });
    }
  }
  return [...doctors.values()];
}

/** Patients an order can be opened for: a dentist's own patients, everyone for the others. */
export async function listLabPatients(actor: Actor) {
  if (!canCreateLabOrder(actor)) return [];
  if (actor.role === "clinician") {
    const own = await listPatients(actor, "");
    return own.map((patient) => ({ id: patient.id, fullName: patient.fullName, phone: patient.phone }));
  }
  const db = await getDb();
  return db
    .select({ id: patients.id, fullName: patients.fullName, phone: patients.phone })
    .from(patients)
    .where(eq(patients.organizationId, actor.organizationId))
    .orderBy(asc(patients.fullName));
}

/** Lab names already used, to offer while typing. */
export async function listLabNames(actor: Actor) {
  const db = await getDb();
  const rows = await db
    .selectDistinct({ labName: labOrders.labName })
    .from(labOrders)
    .where(eq(labOrders.organizationId, actor.organizationId))
    .orderBy(asc(labOrders.labName));
  return rows.map((row) => row.labName);
}

export type LabOrderInput = {
  patientId: string;
  clinicianMembershipId: string;
  /** Branch the order belongs to; the active branch when left empty. */
  clinicId?: string;
  workType: string;
  labName: string;
  /** `YYYY-MM-DD`, or empty. */
  sentAt?: string;
  expectedAt?: string;
  notes?: string;
};

function dayOrNull(value: string | undefined): string | null | undefined {
  const day = (value ?? "").trim();
  if (!day) return null;
  return isDay(day) ? day : undefined;
}

function isUniqueViolation(error: unknown) {
  if (typeof error !== "object" || error === null) return false;
  const code = "code" in error ? String(error.code) : "";
  const message = "message" in error ? String(error.message) : "";
  return code === "23505" || message.toLowerCase().includes("unique");
}

/**
 * Adds one row to the history of an order, then tells whoever it concerns:
 * a notification inside the system, and the hook for outside channels.
 */
async function recordLabEvent(
  actor: Actor,
  orderId: string,
  change: { fromStatus: LabStatus | null; toStatus: LabStatus; note: string },
) {
  const db = await getDb();
  const eventId = crypto.randomUUID();
  const at = new Date();
  await db.insert(labOrderEvents).values({
    id: eventId,
    labOrderId: orderId,
    fromStatus: change.fromStatus,
    toStatus: change.toStatus,
    note: change.note,
    changedBy: actor.userId,
    createdAt: at,
  });

  const rows = await db
    .select(orderColumns)
    .from(labOrders)
    .innerJoin(patients, eq(patients.id, labOrders.patientId))
    .innerJoin(clinics, eq(clinics.id, labOrders.clinicId))
    .innerJoin(memberships, eq(memberships.id, labOrders.clinicianMembershipId))
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(labOrders.id, orderId))
    .limit(1);
  const order = rows[0];
  if (!order) return;

  // Whom it concerns: the dentist the work is for and the lab coordinators, except whoever made the change.
  const coordinators = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.organizationId, actor.organizationId), eq(memberships.role, "lab_coordinator")));
  const recipients = new Set([order.clinicianUserId, ...coordinators.map((row) => row.userId)]);
  recipients.delete(actor.userId);
  if (recipients.size > 0) {
    await db.insert(notifications).values(
      [...recipients].map((userId) => ({
        organizationId: actor.organizationId,
        userId,
        kind: "lab_order_status" as const,
        labOrderId: order.id,
        labOrderEventId: eventId,
        createdAt: at,
      })),
    );
  }

  try {
    await notifyLabEvent({
      eventId,
      organizationId: actor.organizationId,
      clinicId: order.clinicId,
      orderId: order.id,
      orderCode: labOrderCode(order.orderNumber),
      workType: order.workType,
      labName: order.labName,
      expectedAt: order.expectedAt,
      patient: { id: order.patientId, name: order.patientName, phone: order.patientPhone },
      clinician: { userId: order.clinicianUserId, name: order.clinicianName },
      fromStatus: change.fromStatus,
      toStatus: change.toStatus,
      note: change.note,
      changedBy: { userId: actor.userId, name: actor.name },
      at,
    });
  } catch (error) {
    console.error("Lab event hook failed:", error instanceof Error ? error.message : error);
  }
}

/** Opens a new order. Its first history row records the creation. */
export async function createLabOrder(
  actor: Actor,
  input: LabOrderInput,
): Promise<{ id: string } | { error: ErrorCode }> {
  if (!canCreateLabOrder(actor)) return fail("forbidden");
  const labName = input.labName.trim();
  if (!input.patientId || !input.clinicianMembershipId || !labName) return fail("missing");
  if (!UUID.test(input.patientId) || !UUID.test(input.clinicianMembershipId)) return fail("invalid");
  if (!isLabWorkType(input.workType)) return fail("invalid");
  const sentAt = dayOrNull(input.sentAt);
  const expectedAt = dayOrNull(input.expectedAt);
  if (sentAt === undefined || expectedAt === undefined) return fail("invalid");
  if (sentAt && expectedAt && expectedAt < sentAt) return fail("invalid");
  const clinicId = input.clinicId || actor.activeClinic.id;
  if (!actor.clinics.some((clinic) => clinic.id === clinicId)) return fail("forbidden");
  // A dentist opens orders for their own patients, in their own name.
  if (!canUpdateLab(actor) && input.clinicianMembershipId !== actor.membershipId) return fail("forbidden");
  const patient = await accessPatient(actor, input.patientId);
  if (!patient) return fail("not_found");
  const doctors = await listLabDoctors(actor);
  if (!doctors.some((doctor) => doctor.membershipId === input.clinicianMembershipId)) return fail("wrong_department");

  const db = await getDb();
  const id = crypto.randomUUID();
  // The number is the next one in the organization; a clash with a parallel order is retried.
  for (let attempt = 0; ; attempt++) {
    const last = await db
      .select({ value: max(labOrders.orderNumber) })
      .from(labOrders)
      .where(eq(labOrders.organizationId, actor.organizationId));
    try {
      await db.insert(labOrders).values({
        id,
        organizationId: actor.organizationId,
        orderNumber: (last[0]?.value ?? 0) + 1,
        patientId: patient.id,
        clinicId,
        clinicianMembershipId: input.clinicianMembershipId,
        workType: input.workType,
        labName,
        sentAt,
        expectedAt,
        status: "new",
        notes: (input.notes ?? "").trim(),
        createdBy: actor.userId,
      });
      break;
    } catch (error) {
      if (!isUniqueViolation(error) || attempt >= 3) throw error;
    }
  }
  await recordLabEvent(actor, id, { fromStatus: null, toStatus: "new", note: "" });
  return { id };
}

/** Changes the details of an order. The status has its own function, so the history stays complete. */
export async function updateLabOrder(
  actor: Actor,
  id: string,
  input: Partial<Pick<LabOrderInput, "workType" | "labName" | "sentAt" | "expectedAt" | "notes">>,
): Promise<{ ok: true } | { error: ErrorCode }> {
  if (!canUpdateLab(actor)) return fail("forbidden");
  const order = await getLabOrder(actor, id);
  if (!order) return fail("not_found");
  const next: Partial<typeof labOrders.$inferInsert> = {};
  if (input.workType !== undefined) {
    if (!isLabWorkType(input.workType)) return fail("invalid");
    next.workType = input.workType;
  }
  if (input.labName !== undefined) {
    if (!input.labName.trim()) return fail("missing");
    next.labName = input.labName.trim();
  }
  if (input.sentAt !== undefined) {
    const day = dayOrNull(input.sentAt);
    if (day === undefined) return fail("invalid");
    next.sentAt = day;
  }
  if (input.expectedAt !== undefined) {
    const day = dayOrNull(input.expectedAt);
    if (day === undefined) return fail("invalid");
    next.expectedAt = day;
  }
  const sentAt = next.sentAt === undefined ? order.sentAt : next.sentAt;
  const expectedAt = next.expectedAt === undefined ? order.expectedAt : next.expectedAt;
  if (sentAt && expectedAt && expectedAt < sentAt) return fail("invalid");
  if (input.notes !== undefined) next.notes = input.notes.trim();
  const db = await getDb();
  await db
    .update(labOrders)
    .set({ ...next, updatedAt: new Date() })
    .where(eq(labOrders.id, order.id));
  return { ok: true };
}

/**
 * Moves an order to another status. The change is added to the history with
 * who made it and when; nothing already in the history is touched.
 */
export async function setLabOrderStatus(
  actor: Actor,
  id: string,
  status: string,
  note = "",
): Promise<{ ok: true } | { error: ErrorCode }> {
  if (!canUpdateLab(actor)) return fail("forbidden");
  if (!isLabStatus(status)) return fail("invalid");
  const order = await getLabOrder(actor, id);
  if (!order) return fail("not_found");
  if (order.status === status) return fail("invalid");
  const db = await getDb();
  const zone = actor.clinics.find((clinic) => clinic.id === order.clinicId)?.timezone ?? actor.activeClinic.timezone;
  await db
    .update(labOrders)
    .set({
      status,
      // Sending it out stamps the day it left, unless one was already entered.
      sentAt: status === "sent_to_lab" && !order.sentAt ? todayInZone(zone) : order.sentAt,
      updatedAt: new Date(),
    })
    .where(eq(labOrders.id, order.id));
  await recordLabEvent(actor, order.id, { fromStatus: order.status, toStatus: status, note: note.trim() });
  return { ok: true };
}

export type { LabStatus, LabWorkType };
