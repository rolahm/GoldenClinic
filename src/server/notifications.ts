import "server-only";

import { and, count, desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { labOrderEvents, labOrders, notifications, patients, users } from "@/db/schema";
import type { Actor } from "@/lib/auth";
import { isLabStatus, labOrderCode, type LabStatus } from "@/lib/lab";

/** The actor's own notifications, newest first, with what each one is about. */
export async function listNotifications(actor: Actor, options: { unreadOnly?: boolean; limit?: number } = {}) {
  const db = await getDb();
  const rows = await db
    .select({
      id: notifications.id,
      kind: notifications.kind,
      readAt: notifications.readAt,
      createdAt: notifications.createdAt,
      labOrderId: notifications.labOrderId,
      orderNumber: labOrders.orderNumber,
      workType: labOrders.workType,
      patientName: patients.fullName,
      fromStatus: labOrderEvents.fromStatus,
      toStatus: labOrderEvents.toStatus,
      note: labOrderEvents.note,
      changedByName: users.name,
    })
    .from(notifications)
    .leftJoin(labOrders, eq(labOrders.id, notifications.labOrderId))
    .leftJoin(patients, eq(patients.id, labOrders.patientId))
    .leftJoin(labOrderEvents, eq(labOrderEvents.id, notifications.labOrderEventId))
    .leftJoin(users, eq(users.id, labOrderEvents.changedBy))
    .where(
      and(
        eq(notifications.userId, actor.userId),
        eq(notifications.organizationId, actor.organizationId),
        options.unreadOnly ? isNull(notifications.readAt) : undefined,
      ),
    )
    .orderBy(desc(notifications.createdAt))
    .limit(options.limit ?? 100);
  return rows.map((row) => ({
    ...row,
    orderCode: row.orderNumber === null ? null : labOrderCode(row.orderNumber),
    fromStatus: isLabStatus(row.fromStatus) ? row.fromStatus : null,
    toStatus: (isLabStatus(row.toStatus) ? row.toStatus : null) as LabStatus | null,
  }));
}

export async function countUnreadNotifications(actor: Actor) {
  const db = await getDb();
  const rows = await db
    .select({ value: count() })
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, actor.userId),
        eq(notifications.organizationId, actor.organizationId),
        isNull(notifications.readAt),
      ),
    );
  return rows[0]?.value ?? 0;
}

/** Marks the actor's notifications as seen: the given ones, or all of them. */
export async function markNotificationsRead(actor: Actor, ids?: string[]) {
  if (ids && ids.length === 0) return { ok: true as const };
  const db = await getDb();
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.userId, actor.userId),
        isNull(notifications.readAt),
        ids ? inArray(notifications.id, ids) : undefined,
      ),
    );
  return { ok: true as const };
}
