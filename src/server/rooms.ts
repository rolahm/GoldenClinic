import "server-only";

import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { rooms } from "@/db/schema";
import type { Actor } from "@/lib/auth";
import { canManageStaff, type DepartmentKind } from "@/lib/permissions";
import { fail, type ErrorCode } from "@/server/action-state";

/** Rooms in use at the branches this person works in. */
export async function listRooms(actor: Actor) {
  const db = await getDb();
  return db
    .select({
      id: rooms.id,
      clinicId: rooms.clinicId,
      name: rooms.name,
      departmentKind: rooms.departmentKind,
    })
    .from(rooms)
    .where(
      and(
        inArray(
          rooms.clinicId,
          actor.clinics.map((clinic) => clinic.id),
        ),
        eq(rooms.active, true),
      ),
    )
    .orderBy(asc(rooms.departmentKind), asc(rooms.name));
}

export async function addRoom(
  actor: Actor,
  input: { clinicId: string; name: string; departmentKind: DepartmentKind },
): Promise<{ id: string } | { error: ErrorCode }> {
  if (!canManageStaff(actor)) return fail("forbidden");
  const name = input.name.trim();
  if (!name) return fail("missing");
  if (!actor.clinics.some((clinic) => clinic.id === input.clinicId)) return fail("forbidden");
  const db = await getDb();
  // A removed room keeps its row for old appointments, so the same name brings it back.
  const existing = await db
    .select({ id: rooms.id })
    .from(rooms)
    .where(and(eq(rooms.clinicId, input.clinicId), eq(rooms.name, name)))
    .limit(1);
  if (existing[0]) {
    await db
      .update(rooms)
      .set({ active: true, departmentKind: input.departmentKind })
      .where(eq(rooms.id, existing[0].id));
    return { id: existing[0].id };
  }
  const id = crypto.randomUUID();
  await db.insert(rooms).values({
    id,
    clinicId: input.clinicId,
    name,
    departmentKind: input.departmentKind,
  });
  return { id };
}

/** Takes a room out of use. Past appointments keep showing it. */
export async function removeRoom(actor: Actor, roomId: string): Promise<{ ok: true } | { error: ErrorCode }> {
  if (!canManageStaff(actor)) return fail("forbidden");
  const db = await getDb();
  const found = await db.select({ clinicId: rooms.clinicId }).from(rooms).where(eq(rooms.id, roomId)).limit(1);
  if (!found[0] || !actor.clinics.some((clinic) => clinic.id === found[0].clinicId)) return fail("not_found");
  await db.update(rooms).set({ active: false }).where(eq(rooms.id, roomId));
  return { ok: true };
}
