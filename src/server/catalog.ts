import "server-only";

import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { appointments, packages, patientPackages, services, treatmentPlanItems } from "@/db/schema";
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
    id?: string;
    name: string;
    serviceId: string;
    sessionCount: number;
    priceMinor: number;
    active?: boolean;
  },
): Promise<{ id: string } | { error: ErrorCode }> {
  if (!canManageCatalog(actor)) return fail("forbidden");
  if (!input.name.trim() || input.sessionCount <= 0 || input.priceMinor < 0) return fail("invalid");
  const db = await getDb();
  if (input.id) {
    // The service stays as sold: packages already bought count sessions of it.
    const changed = await db
      .update(packages)
      .set({
        name: input.name.trim(),
        sessionCount: input.sessionCount,
        priceMinor: input.priceMinor,
        active: input.active ?? true,
      })
      .where(and(eq(packages.id, input.id), eq(packages.organizationId, actor.organizationId)))
      .returning({ id: packages.id });
    return changed[0] ? { id: changed[0].id } : fail("not_found");
  }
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

/**
 * Removes a service that was never used. One that appears in a visit, a
 * treatment plan or a package stays, so past records keep their meaning;
 * switching it off hides it from new bookings instead.
 */
export async function deleteService(actor: Actor, id: string): Promise<{ ok: true } | { error: ErrorCode }> {
  if (!canManageCatalog(actor)) return fail("forbidden");
  const db = await getDb();
  const own = and(eq(services.id, id), eq(services.organizationId, actor.organizationId));
  const existing = await db.select({ id: services.id }).from(services).where(own).limit(1);
  if (!existing[0]) return fail("not_found");
  const [visit, line, pack] = await Promise.all([
    db.select({ id: appointments.id }).from(appointments).where(eq(appointments.serviceId, id)).limit(1),
    db.select({ id: treatmentPlanItems.id }).from(treatmentPlanItems).where(eq(treatmentPlanItems.serviceId, id)).limit(1),
    db.select({ id: packages.id }).from(packages).where(eq(packages.serviceId, id)).limit(1),
  ]);
  if (visit[0] || line[0] || pack[0]) return fail("in_use");
  await db.delete(services).where(own);
  return { ok: true };
}

/** Removes a package nobody bought and no treatment plan mentions. */
export async function deletePackage(actor: Actor, id: string): Promise<{ ok: true } | { error: ErrorCode }> {
  if (!canManageCatalog(actor)) return fail("forbidden");
  const db = await getDb();
  const own = and(eq(packages.id, id), eq(packages.organizationId, actor.organizationId));
  const existing = await db.select({ id: packages.id }).from(packages).where(own).limit(1);
  if (!existing[0]) return fail("not_found");
  const [sold, line] = await Promise.all([
    db.select({ id: patientPackages.id }).from(patientPackages).where(eq(patientPackages.packageId, id)).limit(1),
    db.select({ id: treatmentPlanItems.id }).from(treatmentPlanItems).where(eq(treatmentPlanItems.packageId, id)).limit(1),
  ]);
  if (sold[0] || line[0]) return fail("in_use");
  await db.delete(packages).where(own);
  return { ok: true };
}
