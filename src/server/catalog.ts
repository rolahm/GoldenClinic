import "server-only";

import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { packages, services } from "@/db/schema";
import type { Actor } from "@/lib/auth";
import { canManageCatalog, type DepartmentKind } from "@/lib/permissions";
import { fail, type ErrorCode } from "@/server/action-state";

export async function listCatalog(actor: Actor) {
  const db = await getDb();
  const serviceRows = await db
    .select()
    .from(services)
    .where(eq(services.organizationId, actor.organizationId));
  const packageRows = await db
    .select()
    .from(packages)
    .where(eq(packages.organizationId, actor.organizationId));
  return { services: serviceRows, packages: packageRows };
}

export async function saveService(
  actor: Actor,
  input: {
    id?: string;
    name: string;
    departmentKind: DepartmentKind;
    durationMinutes: number;
    priceMinor: number;
    active: boolean;
  },
): Promise<{ id: string } | { error: ErrorCode }> {
  if (!canManageCatalog(actor)) return fail("forbidden");
  if (!input.name.trim() || input.durationMinutes <= 0 || input.priceMinor < 0) return fail("invalid");
  const db = await getDb();
  if (input.id) {
    const existing = await db
      .select()
      .from(services)
      .where(and(eq(services.id, input.id), eq(services.organizationId, actor.organizationId)))
      .limit(1);
    if (!existing[0]) return fail("not_found");
    await db
      .update(services)
      .set({
        name: input.name.trim(),
        departmentKind: input.departmentKind,
        durationMinutes: input.durationMinutes,
        priceMinor: input.priceMinor,
        active: input.active,
      })
      .where(eq(services.id, input.id));
    return { id: input.id };
  }
  const id = crypto.randomUUID();
  await db.insert(services).values({
    id,
    organizationId: actor.organizationId,
    name: input.name.trim(),
    departmentKind: input.departmentKind,
    durationMinutes: input.durationMinutes,
    priceMinor: input.priceMinor,
    active: input.active,
  });
  return { id };
}

export async function savePackage(
  actor: Actor,
  input: {
    name: string;
    serviceId: string;
    sessionCount: number;
    priceMinor: number;
  },
): Promise<{ id: string } | { error: ErrorCode }> {
  if (!canManageCatalog(actor)) return fail("forbidden");
  if (!input.name.trim() || input.sessionCount <= 0 || input.priceMinor < 0) return fail("invalid");
  const db = await getDb();
  const service = await db
    .select()
    .from(services)
    .where(and(eq(services.id, input.serviceId), eq(services.organizationId, actor.organizationId)))
    .limit(1);
  if (!service[0]) return fail("not_found");
  const id = crypto.randomUUID();
  await db.insert(packages).values({
    id,
    organizationId: actor.organizationId,
    serviceId: service[0].id,
    departmentKind: service[0].departmentKind,
    name: input.name.trim(),
    sessionCount: input.sessionCount,
    priceMinor: input.priceMinor,
    active: true,
  });
  return { id };
}
