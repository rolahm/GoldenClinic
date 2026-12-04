import "server-only";

import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  clinicalNotes,
  packages,
  services,
  toothCharts,
  treatmentPlanItems,
  treatmentPlans,
  users,
} from "@/db/schema";
import type { Actor } from "@/lib/auth";
import { canEditClinical, canEditOdontogram, canSeeMoney, type DepartmentKind } from "@/lib/permissions";
import { isFdiTooth, type ToothStatus } from "@/lib/teeth";
import { fail, type ErrorCode } from "@/server/action-state";
import { patientCharges } from "@/server/ledger";
import { accessPatient } from "@/server/patients";

export async function listTeeth(patientId: string) {
  const db = await getDb();
  return db.select().from(toothCharts).where(eq(toothCharts.patientId, patientId));
}

export async function saveTeeth(
  actor: Actor,
  patientId: string,
  teeth: { toothFdi: number; status: ToothStatus; note: string }[],
): Promise<{ ok: true } | { error: ErrorCode }> {
  if (!canEditOdontogram(actor)) return fail("forbidden");
  const patient = await accessPatient(actor, patientId);
  if (!patient) return fail("not_found");
  const db = await getDb();
  for (const tooth of teeth) {
    if (!isFdiTooth(tooth.toothFdi)) return fail("invalid");
    await db
      .insert(toothCharts)
      .values({
        id: crypto.randomUUID(),
        patientId,
        toothFdi: tooth.toothFdi,
        status: tooth.status,
        note: tooth.note.trim(),
        updatedBy: actor.userId,
      })
      .onConflictDoUpdate({
        target: [toothCharts.patientId, toothCharts.toothFdi],
        set: {
          status: tooth.status,
          note: tooth.note.trim(),
          updatedBy: actor.userId,
          updatedAt: new Date(),
        },
      });
  }
  return { ok: true };
}

export async function listNotes(patientId: string) {
  const db = await getDb();
  return db
    .select({
      id: clinicalNotes.id,
      departmentKind: clinicalNotes.departmentKind,
      body: clinicalNotes.body,
      source: clinicalNotes.source,
      createdAt: clinicalNotes.createdAt,
      authorName: users.name,
    })
    .from(clinicalNotes)
    .innerJoin(users, eq(users.id, clinicalNotes.authorId))
    .where(eq(clinicalNotes.patientId, patientId))
    .orderBy(desc(clinicalNotes.createdAt));
}

export async function addNote(
  actor: Actor,
  input: {
    patientId: string;
    body: string;
    /** "voice" when some of the note was dictated. */
    source?: "manual" | "voice";
  },
): Promise<{ id: string } | { error: ErrorCode }> {
  // The clinical record is the dentist's.
  if (!canEditOdontogram(actor)) return fail("forbidden");
  const patient = await accessPatient(actor, input.patientId);
  if (!patient) return fail("not_found");
  const body = input.body.trim();
  if (!body) return fail("missing");
  const db = await getDb();
  const id = crypto.randomUUID();
  await db.insert(clinicalNotes).values({
    id,
    patientId: input.patientId,
    authorId: actor.userId,
    departmentKind: "dental",
    body,
    source: input.source ?? "manual",
  });
  return { id };
}

/**
 * Treatment plans with their lines. Prices and what was billed and paid for
 * each line are only filled in for staff who may see money.
 */
export async function listPlans(actor: Actor, patientId: string) {
  const db = await getDb();
  const plans = await db
    .select()
    .from(treatmentPlans)
    .where(eq(treatmentPlans.patientId, patientId))
    .orderBy(desc(treatmentPlans.createdAt));
  if (plans.length === 0) return [];
  const byPlan = await db
    .select({
      id: treatmentPlanItems.id,
      planId: treatmentPlanItems.planId,
      serviceId: treatmentPlanItems.serviceId,
      serviceName: services.name,
      servicePriceMinor: services.priceMinor,
      packageName: packages.name,
      packagePriceMinor: packages.priceMinor,
      toothFdi: treatmentPlanItems.toothFdi,
      notes: treatmentPlanItems.notes,
      status: treatmentPlanItems.status,
    })
    .from(treatmentPlanItems)
    .leftJoin(services, eq(services.id, treatmentPlanItems.serviceId))
    .leftJoin(packages, eq(packages.id, treatmentPlanItems.packageId))
    .innerJoin(treatmentPlans, eq(treatmentPlans.id, treatmentPlanItems.planId))
    .where(eq(treatmentPlans.patientId, patientId))
    .orderBy(asc(treatmentPlanItems.createdAt), asc(treatmentPlanItems.id));
  const money = canSeeMoney(actor);
  const charges = await patientCharges(actor, patientId);
  const lines = byPlan.map(({ serviceId, servicePriceMinor, packagePriceMinor, ...item }) => {
    const charge = charges.find((entry) => entry.treatmentPlanItemId === item.id);
    return {
      ...item,
      /** A package line is billed by selling the package, at the package's price. */
      isPackage: !serviceId,
      /** List price of the service or package. */
      priceMinor: money ? (serviceId ? servicePriceMinor : packagePriceMinor) : null,
      /** What was put on the bill for this line; null while it is not billed. */
      billedMinor: charge ? charge.amountMinor : null,
      /** Ledger id of that charge, for changing its price. */
      chargeId: charge ? charge.id : null,
      /** The price before it was changed for this patient; null while it is unchanged. */
      listMinor: charge ? charge.listAmountMinor : null,
      paidMinor: charge ? charge.paidMinor : 0,
      /** The charge can still be taken back: nothing paid, and no package was sold for it. */
      canUnbill: charge !== undefined && charge.paidMinor === 0 && charge.source === "plan",
    };
  });
  return plans.map((plan) => ({
    ...plan,
    items: lines.filter((item) => item.planId === plan.id),
  }));
}

export async function addPlanItem(
  actor: Actor,
  input: {
    patientId: string;
    departmentKind: DepartmentKind;
    serviceId: string;
    packageId: string;
    toothFdi: string;
    notes: string;
  },
): Promise<{ id: string } | { error: ErrorCode }> {
  if (!canEditClinical(actor, input.departmentKind)) {
    return fail("forbidden");
  }
  const patient = await accessPatient(actor, input.patientId);
  if (!patient) return fail("not_found");
  if (!input.serviceId && !input.packageId) return fail("missing");
  const tooth = input.toothFdi.trim() ? Number(input.toothFdi) : null;
  if (tooth !== null && !isFdiTooth(tooth)) return fail("invalid");
  const db = await getDb();
  const existing = await db
    .select()
    .from(treatmentPlans)
    .where(
      and(
        eq(treatmentPlans.patientId, input.patientId),
        eq(treatmentPlans.departmentKind, input.departmentKind),
        eq(treatmentPlans.status, "active"),
      ),
    )
    .limit(1);
  let planId = existing[0]?.id;
  if (!planId) {
    planId = crypto.randomUUID();
    await db.insert(treatmentPlans).values({
      id: planId,
      patientId: input.patientId,
      departmentKind: input.departmentKind,
      title: input.departmentKind === "dental" ? "خطة علاج أسنان" : "خطة علاج تجميل",
      status: "active",
      createdBy: actor.userId,
    });
  }
  const id = crypto.randomUUID();
  await db.insert(treatmentPlanItems).values({
    id,
    planId,
    serviceId: input.serviceId || null,
    packageId: input.packageId || null,
    toothFdi: tooth,
    notes: input.notes.trim(),
    status: "planned",
  });
  return { id };
}

export async function setPlanItemStatus(
  actor: Actor,
  patientId: string,
  itemId: string,
  status: "planned" | "done",
): Promise<{ ok: true } | { error: ErrorCode }> {
  const patient = await accessPatient(actor, patientId);
  if (!patient) return fail("not_found");
  const db = await getDb();
  const rows = await db
    .select({
      id: treatmentPlanItems.id,
      departmentKind: treatmentPlans.departmentKind,
    })
    .from(treatmentPlanItems)
    .innerJoin(treatmentPlans, eq(treatmentPlans.id, treatmentPlanItems.planId))
    .where(and(eq(treatmentPlanItems.id, itemId), eq(treatmentPlans.patientId, patientId)))
    .limit(1);
  const item = rows[0];
  if (!item) return fail("not_found");
  if (!canEditClinical(actor, item.departmentKind)) {
    return fail("forbidden");
  }
  await db.update(treatmentPlanItems).set({ status }).where(eq(treatmentPlanItems.id, itemId));
  return { ok: true };
}
