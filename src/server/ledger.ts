import "server-only";

import { and, asc, desc, eq, gte, lt } from "drizzle-orm";
import { getDb } from "@/db";
import {
  appointments,
  clinics,
  departments,
  ledgerEntries,
  packages,
  patientPackages,
  patients,
  services,
  treatmentPlanItems,
  treatmentPlans,
} from "@/db/schema";
import type { Actor } from "@/lib/auth";
import { balanceMinor } from "@/lib/money";
import { canSeeMoney, canSeeRevenue, type DepartmentKind } from "@/lib/permissions";
import { fail, type ErrorCode } from "@/server/action-state";

export async function ledgerForPatients(organizationId: string, patientIds?: string[]) {
  const db = await getDb();
  const rows = await db
    .select()
    .from(ledgerEntries)
    .where(eq(ledgerEntries.organizationId, organizationId));
  const totals = new Map<string, { charges: number; payments: number }>();
  for (const row of rows) {
    if (patientIds && !patientIds.includes(row.patientId)) continue;
    const current = totals.get(row.patientId) ?? { charges: 0, payments: 0 };
    if (row.type === "charge") current.charges += row.amountMinor;
    else current.payments += row.amountMinor;
    totals.set(row.patientId, current);
  }
  return totals;
}

type Entry = typeof ledgerEntries.$inferSelect;

/** A charge on a patient's account and how much of it is paid. */
export type ChargeState = Pick<
  Entry,
  "id" | "amountMinor" | "listAmountMinor" | "source" | "appointmentId" | "patientPackageId" | "treatmentPlanItemId"
> & { paidMinor: number };

/**
 * Works out what is paid toward each charge. A payment taken for a visit or a
 * treatment-plan line counts there first; whatever is left, and every payment
 * made on account, settles the oldest open charges.
 */
/** Every charge with what is paid toward it, and for each payment the charges it settled, in order. */
export type Settlement = { charges: ChargeState[]; paidFor: Map<string, string[]> };

function settleAccount(entries: Entry[]): Settlement {
  const ordered = [...entries].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const charges = ordered
    .filter((entry) => entry.type === "charge")
    .map((entry) => ({
      id: entry.id,
      amountMinor: entry.amountMinor,
      listAmountMinor: entry.listAmountMinor,
      source: entry.source,
      appointmentId: entry.appointmentId,
      patientPackageId: entry.patientPackageId,
      treatmentPlanItemId: entry.treatmentPlanItemId,
      paidMinor: 0,
    }));
  const paidFor = new Map<string, string[]>();
  const put = (paymentId: string, charge: ChargeState, amount: number) => {
    charge.paidMinor += amount;
    paidFor.set(paymentId, [...(paidFor.get(paymentId) ?? []), charge.id]);
  };
  // A payment settles the charge it was taken for. Anything beyond that, and older
  // payments recorded without a charge, settle the oldest open charges first.
  const loose: { id: string; left: number }[] = [];
  for (const payment of ordered.filter((entry) => entry.type === "payment")) {
    const target = charges.find(
      (charge) =>
        (payment.appointmentId !== null && charge.appointmentId === payment.appointmentId) ||
        (payment.treatmentPlanItemId !== null && charge.treatmentPlanItemId === payment.treatmentPlanItemId) ||
        (payment.patientPackageId !== null && charge.patientPackageId === payment.patientPackageId),
    );
    const used = target ? Math.min(payment.amountMinor, target.amountMinor - target.paidMinor) : 0;
    if (target && used > 0) put(payment.id, target, used);
    if (payment.amountMinor > used) loose.push({ id: payment.id, left: payment.amountMinor - used });
  }
  for (const charge of charges) {
    for (const money of loose) {
      const open = charge.amountMinor - charge.paidMinor;
      if (open <= 0) break;
      const used = Math.min(money.left, open);
      if (used <= 0) continue;
      put(money.id, charge, used);
      money.left -= used;
    }
  }
  return { charges, paidFor };
}

async function settlementOf(organizationId: string, patientId: string) {
  const db = await getDb();
  const entries = await db
    .select()
    .from(ledgerEntries)
    .where(and(eq(ledgerEntries.patientId, patientId), eq(ledgerEntries.organizationId, organizationId)));
  return settleAccount(entries);
}

/** What is paid so far toward the charge of one visit; zero while the visit is not billed. */
export async function visitPaidMinor(organizationId: string, patientId: string, appointmentId: string) {
  const { charges } = await settlementOf(organizationId, patientId);
  return charges.find((item) => item.appointmentId === appointmentId && item.source === "appointment")?.paidMinor ?? 0;
}

/** Every charge on one patient's account with what is paid toward it. Empty for staff who may not see money. */
export async function patientCharges(actor: Actor, patientId: string) {
  return (await patientSettlement(actor, patientId)).charges;
}

/** One patient's account settled: charges with what is paid, and what each payment went toward. */
export async function patientSettlement(actor: Actor, patientId: string): Promise<Settlement> {
  if (!canSeeMoney(actor)) return { charges: [], paidFor: new Map() };
  return settlementOf(actor.organizationId, patientId);
}

export async function patientBalance(actor: Actor, patientId: string) {
  const totals = await ledgerForPatients(actor.organizationId, [patientId]);
  const row = totals.get(patientId) ?? { charges: 0, payments: 0 };
  return { ...row, balance: balanceMinor(row.charges, row.payments) };
}

/** Charges and payments on one patient file, newest first, across all branches. */
export async function listPatientLedger(actor: Actor, patientId: string) {
  if (!canSeeMoney(actor)) return [];
  const db = await getDb();
  return db
    .select({
      id: ledgerEntries.id,
      type: ledgerEntries.type,
      amountMinor: ledgerEntries.amountMinor,
      listAmountMinor: ledgerEntries.listAmountMinor,
      method: ledgerEntries.method,
      note: ledgerEntries.note,
      createdAt: ledgerEntries.createdAt,
      clinicName: clinics.name,
      source: ledgerEntries.source,
      appointmentId: ledgerEntries.appointmentId,
      treatmentPlanItemId: ledgerEntries.treatmentPlanItemId,
      patientPackageId: ledgerEntries.patientPackageId,
      departmentKind: departments.kind,
      packageKind: packages.departmentKind,
      planKind: treatmentPlans.departmentKind,
    })
    .from(ledgerEntries)
    .innerJoin(clinics, eq(clinics.id, ledgerEntries.clinicId))
    .leftJoin(appointments, eq(appointments.id, ledgerEntries.appointmentId))
    .leftJoin(departments, eq(departments.id, appointments.departmentId))
    .leftJoin(patientPackages, eq(patientPackages.id, ledgerEntries.patientPackageId))
    .leftJoin(packages, eq(packages.id, patientPackages.packageId))
    .leftJoin(treatmentPlanItems, eq(treatmentPlanItems.id, ledgerEntries.treatmentPlanItemId))
    .leftJoin(treatmentPlans, eq(treatmentPlans.id, treatmentPlanItems.planId))
    .where(
      and(
        eq(ledgerEntries.patientId, patientId),
        eq(ledgerEntries.organizationId, actor.organizationId),
      ),
    )
    .orderBy(desc(ledgerEntries.createdAt));
}

export async function listUnpaid(actor: Actor) {
  if (!canSeeMoney(actor)) return [];
  const db = await getDb();
  const people = await db
    .select({
      id: patients.id,
      fullName: patients.fullName,
      phone: patients.phone,
    })
    .from(patients)
    .where(eq(patients.organizationId, actor.organizationId));
  const totals = await ledgerForPatients(actor.organizationId);
  const visits = await db
    .select({ patientId: appointments.patientId, startsAt: appointments.startsAt })
    .from(appointments)
    .where(eq(appointments.organizationId, actor.organizationId));
  const lastVisit = new Map<string, Date>();
  for (const visit of visits) {
    const current = lastVisit.get(visit.patientId);
    if (!current || visit.startsAt > current) lastVisit.set(visit.patientId, visit.startsAt);
  }
  return people
    .map((person) => {
      const money = totals.get(person.id) ?? { charges: 0, payments: 0 };
      return {
        ...person,
        ...money,
        balance: balanceMinor(money.charges, money.payments),
        lastVisit: lastVisit.get(person.id) ?? null,
      };
    })
    .filter((person) => person.balance > 0)
    .sort((a, b) => b.balance - a.balance);
}

export async function sellPackage(
  actor: Actor,
  patientId: string,
  packageId: string,
  /** Set when the sale bills a treatment-plan line. */
  planItemId?: string,
): Promise<{ id: string } | { error: ErrorCode }> {
  if (!canSeeMoney(actor)) return fail("forbidden");
  const db = await getDb();
  const patient = await db
    .select()
    .from(patients)
    .where(and(eq(patients.id, patientId), eq(patients.organizationId, actor.organizationId)))
    .limit(1);
  const pack = await db
    .select()
    .from(packages)
    .where(
      and(
        eq(packages.id, packageId),
        eq(packages.organizationId, actor.organizationId),
        eq(packages.active, true),
      ),
    )
    .limit(1);
  if (!patient[0] || !pack[0]) return fail("not_found");
  const id = crypto.randomUUID();
  await db.insert(patientPackages).values({
    id,
    patientId,
    packageId,
    clinicId: actor.activeClinic.id,
    totalSessions: pack[0].sessionCount,
    priceMinor: pack[0].priceMinor,
    soldBy: actor.userId,
  });
  await db.insert(ledgerEntries).values({
    id: crypto.randomUUID(),
    organizationId: actor.organizationId,
    clinicId: actor.activeClinic.id,
    patientId,
    type: "charge",
    amountMinor: pack[0].priceMinor,
    source: "package",
    patientPackageId: id,
    treatmentPlanItemId: planItemId ?? null,
    note: pack[0].name,
    createdBy: actor.userId,
  });
  return { id };
}

/** One treatment-plan line of this patient, with what it has been billed and paid so far. */
async function planItemAccount(actor: Actor, patientId: string, itemId: string) {
  const db = await getDb();
  const rows = await db
    .select({
      id: treatmentPlanItems.id,
      serviceId: treatmentPlanItems.serviceId,
      packageId: treatmentPlanItems.packageId,
      toothFdi: treatmentPlanItems.toothFdi,
      serviceName: services.name,
    })
    .from(treatmentPlanItems)
    .innerJoin(treatmentPlans, eq(treatmentPlans.id, treatmentPlanItems.planId))
    .innerJoin(patients, eq(patients.id, treatmentPlans.patientId))
    .leftJoin(services, eq(services.id, treatmentPlanItems.serviceId))
    .where(
      and(
        eq(treatmentPlanItems.id, itemId),
        eq(treatmentPlans.patientId, patientId),
        eq(patients.organizationId, actor.organizationId),
      ),
    )
    .limit(1);
  const item = rows[0];
  if (!item) return null;
  const entries = await db
    .select()
    .from(ledgerEntries)
    .where(and(eq(ledgerEntries.treatmentPlanItemId, itemId), eq(ledgerEntries.patientId, patientId)));
  const charges = entries.filter((entry) => entry.type === "charge");
  const sum = (list: typeof entries) => list.reduce((total, entry) => total + entry.amountMinor, 0);
  return {
    item,
    charges,
    billed: charges.length > 0 ? sum(charges) : null,
    paid: sum(entries.filter((entry) => entry.type === "payment")),
  };
}

/**
 * Puts a treatment-plan line on the patient's bill so it can be paid.
 * A package line sells the package at its own price, which also makes its sessions bookable.
 */
export async function billPlanItem(
  actor: Actor,
  input: { patientId: string; itemId: string; amountMinor: number | null },
): Promise<{ ok: true } | { error: ErrorCode }> {
  if (!canSeeMoney(actor)) return fail("forbidden");
  const account = await planItemAccount(actor, input.patientId, input.itemId);
  if (!account) return fail("not_found");
  if (account.billed !== null) return fail("plan_billed");
  const { item } = account;
  if (!item.serviceId) {
    if (!item.packageId) return fail("invalid");
    const sold = await sellPackage(actor, input.patientId, item.packageId, item.id);
    return "error" in sold ? sold : { ok: true };
  }
  if (!input.amountMinor || input.amountMinor <= 0) return fail("invalid");
  const db = await getDb();
  await db.insert(ledgerEntries).values({
    id: crypto.randomUUID(),
    organizationId: actor.organizationId,
    clinicId: actor.activeClinic.id,
    patientId: input.patientId,
    type: "charge",
    amountMinor: input.amountMinor,
    source: "plan",
    treatmentPlanItemId: item.id,
    note: item.toothFdi ? `${item.serviceName} (${item.toothFdi})` : (item.serviceName ?? ""),
    createdBy: actor.userId,
  });
  return { ok: true };
}

/** Takes a treatment-plan line back off the bill. Only while nothing has been paid for it. */
export async function unbillPlanItem(
  actor: Actor,
  patientId: string,
  itemId: string,
): Promise<{ ok: true } | { error: ErrorCode }> {
  if (!canSeeMoney(actor)) return fail("forbidden");
  const account = await planItemAccount(actor, patientId, itemId);
  if (!account) return fail("not_found");
  if (account.paid > 0) return fail("plan_paid");
  // A sold package stays: its sessions may already be booked.
  if (account.charges.some((charge) => charge.source !== "plan")) return fail("invalid");
  const db = await getDb();
  await db
    .delete(ledgerEntries)
    .where(
      and(
        eq(ledgerEntries.treatmentPlanItemId, itemId),
        eq(ledgerEntries.patientId, patientId),
        eq(ledgerEntries.type, "charge"),
        eq(ledgerEntries.source, "plan"),
      ),
    );
  return { ok: true };
}

/**
 * Gives one billed treatment another price for this patient, such as a discount.
 * The price list stays as it is, and the charge remembers what it was before.
 */
export async function setChargePrice(
  actor: Actor,
  input: { patientId: string; chargeId: string; amountMinor: number },
): Promise<{ ok: true } | { error: ErrorCode }> {
  if (!canSeeMoney(actor)) return fail("forbidden");
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor < 0) return fail("invalid");
  if (!input.chargeId) return fail("missing");
  const { charges } = await settlementOf(actor.organizationId, input.patientId);
  const charge = charges.find((item) => item.id === input.chargeId);
  if (!charge) return fail("not_found");
  // What is already paid for it cannot end up above its price.
  if (input.amountMinor < charge.paidMinor) return fail("under_paid");
  const list = charge.listAmountMinor ?? charge.amountMinor;
  const db = await getDb();
  await db
    .update(ledgerEntries)
    .set({ amountMinor: input.amountMinor, listAmountMinor: input.amountMinor === list ? null : list })
    .where(eq(ledgerEntries.id, charge.id));
  // A sold package and a visit carry their own price too.
  if (charge.source === "package" && charge.patientPackageId) {
    await db
      .update(patientPackages)
      .set({ priceMinor: input.amountMinor })
      .where(eq(patientPackages.id, charge.patientPackageId));
  }
  if (charge.source === "appointment" && charge.appointmentId) {
    await db
      .update(appointments)
      .set({ priceMinor: input.amountMinor === list ? null : input.amountMinor })
      .where(eq(appointments.id, charge.appointmentId));
  }
  return { ok: true };
}

/**
 * Sets what one visit costs this patient. Before the patient arrives the price
 * waits on the visit; once the visit is billed, its charge changes with it.
 */
export async function setVisitPrice(
  actor: Actor,
  input: { patientId: string; appointmentId: string; amountMinor: number },
): Promise<{ ok: true } | { error: ErrorCode }> {
  if (!canSeeMoney(actor)) return fail("forbidden");
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor < 0) return fail("invalid");
  const db = await getDb();
  const rows = await db
    .select({
      id: appointments.id,
      patientPackageId: appointments.patientPackageId,
      listMinor: services.priceMinor,
    })
    .from(appointments)
    .leftJoin(services, eq(services.id, appointments.serviceId))
    .where(
      and(
        eq(appointments.id, input.appointmentId),
        eq(appointments.patientId, input.patientId),
        eq(appointments.organizationId, actor.organizationId),
      ),
    )
    .limit(1);
  const visit = rows[0];
  if (!visit) return fail("not_found");
  // A package session is paid for with its package.
  if (visit.patientPackageId) return fail("invalid");
  const { charges } = await settlementOf(actor.organizationId, input.patientId);
  const charge = charges.find((item) => item.appointmentId === visit.id && item.source === "appointment");
  if (charge) return setChargePrice(actor, { patientId: input.patientId, chargeId: charge.id, amountMinor: input.amountMinor });
  await db
    .update(appointments)
    .set({ priceMinor: input.amountMinor === visit.listMinor ? null : input.amountMinor })
    .where(eq(appointments.id, visit.id));
  return { ok: true };
}

/** One package sold to this patient, with its charge and how many sessions were attended. */
async function soldPackage(actor: Actor, patientId: string, patientPackageId: string) {
  const db = await getDb();
  const rows = await db
    .select({ id: patientPackages.id })
    .from(patientPackages)
    .innerJoin(patients, eq(patients.id, patientPackages.patientId))
    .where(
      and(
        eq(patientPackages.id, patientPackageId),
        eq(patientPackages.patientId, patientId),
        eq(patients.organizationId, actor.organizationId),
      ),
    )
    .limit(1);
  if (!rows[0]) return null;
  const attended = await db
    .select({ id: appointments.id })
    .from(appointments)
    .where(and(eq(appointments.patientPackageId, patientPackageId), eq(appointments.status, "arrived")));
  const { charges } = await settlementOf(actor.organizationId, patientId);
  return {
    id: rows[0].id,
    used: attended.length,
    charge: charges.find((item) => item.patientPackageId === patientPackageId && item.source === "package"),
  };
}

/** Changes the price or the number of sessions of a package this patient bought. */
export async function updatePatientPackage(
  actor: Actor,
  input: { patientId: string; patientPackageId: string; amountMinor: number; totalSessions: number },
): Promise<{ ok: true } | { error: ErrorCode }> {
  if (!canSeeMoney(actor)) return fail("forbidden");
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor < 0) return fail("invalid");
  if (!Number.isSafeInteger(input.totalSessions) || input.totalSessions < 1) return fail("invalid");
  const sold = await soldPackage(actor, input.patientId, input.patientPackageId);
  if (!sold) return fail("not_found");
  // Sessions already attended stay counted.
  if (input.totalSessions < sold.used) return fail("package_sessions");
  if (sold.charge) {
    const priced = await setChargePrice(actor, {
      patientId: input.patientId,
      chargeId: sold.charge.id,
      amountMinor: input.amountMinor,
    });
    if ("error" in priced) return priced;
  }
  const db = await getDb();
  await db
    .update(patientPackages)
    .set({ priceMinor: input.amountMinor, totalSessions: input.totalSessions })
    .where(eq(patientPackages.id, sold.id));
  return { ok: true };
}

/**
 * Takes a package back off a patient's file, with its charge. Only while no
 * session was attended and nothing is paid for it. Sessions still booked on
 * it stay in the diary as ordinary visits.
 */
export async function deletePatientPackage(
  actor: Actor,
  patientId: string,
  patientPackageId: string,
): Promise<{ ok: true } | { error: ErrorCode }> {
  if (!canSeeMoney(actor)) return fail("forbidden");
  const sold = await soldPackage(actor, patientId, patientPackageId);
  if (!sold) return fail("not_found");
  if (sold.used > 0) return fail("package_used");
  const db = await getDb();
  const paid = await db
    .select({ id: ledgerEntries.id })
    .from(ledgerEntries)
    .where(and(eq(ledgerEntries.patientPackageId, sold.id), eq(ledgerEntries.type, "payment")))
    .limit(1);
  if (paid.length > 0 || (sold.charge && sold.charge.paidMinor > 0)) return fail("plan_paid");
  await db.update(appointments).set({ patientPackageId: null }).where(eq(appointments.patientPackageId, sold.id));
  await db.delete(ledgerEntries).where(eq(ledgerEntries.patientPackageId, sold.id));
  await db.delete(patientPackages).where(eq(patientPackages.id, sold.id));
  return { ok: true };
}

export async function recordPayment(
  actor: Actor,
  input: {
    patientId: string;
    amountMinor: number;
    method: "cash" | "card" | "transfer";
    note: string;
    /** Ledger id of the charge the payment is taken for. Every payment is for one treatment. */
    chargeId: string;
  },
): Promise<{ id: string } | { error: ErrorCode }> {
  if (!canSeeMoney(actor)) return fail("forbidden");
  if (!input.amountMinor || input.amountMinor <= 0) return fail("invalid");
  // A payment for one charge carries that charge's links, so it settles there and counts for its department.
  if (!input.chargeId) return fail("missing");
  const { charges } = await settlementOf(actor.organizationId, input.patientId);
  const charge = charges.find((item) => item.id === input.chargeId);
  if (!charge) return fail("not_found");
  if (input.amountMinor > charge.amountMinor - charge.paidMinor) return fail("over_amount");
  const db = await getDb();
  const patient = await db
    .select({ id: patients.id })
    .from(patients)
    .where(and(eq(patients.id, input.patientId), eq(patients.organizationId, actor.organizationId)))
    .limit(1);
  if (!patient[0]) return fail("not_found");
  const id = crypto.randomUUID();
  await db.insert(ledgerEntries).values({
    id,
    organizationId: actor.organizationId,
    clinicId: actor.activeClinic.id,
    patientId: input.patientId,
    type: "payment",
    amountMinor: input.amountMinor,
    method: input.method,
    source: "manual",
    appointmentId: charge.appointmentId,
    treatmentPlanItemId: charge.treatmentPlanItemId,
    patientPackageId: charge.patientPackageId,
    note: input.note.trim(),
    createdBy: actor.userId,
  });
  return { id };
}

export async function listPayments(actor: Actor, from: Date, to: Date) {
  if (!canSeeRevenue(actor)) return [];
  const db = await getDb();
  return db
    .select({
      id: ledgerEntries.id,
      amountMinor: ledgerEntries.amountMinor,
      clinicId: ledgerEntries.clinicId,
      createdAt: ledgerEntries.createdAt,
      appointmentId: ledgerEntries.appointmentId,
      patientPackageId: ledgerEntries.patientPackageId,
      departmentKind: departments.kind,
      packageKind: packages.departmentKind,
      planKind: treatmentPlans.departmentKind,
    })
    .from(ledgerEntries)
    .leftJoin(appointments, eq(appointments.id, ledgerEntries.appointmentId))
    .leftJoin(departments, eq(departments.id, appointments.departmentId))
    .leftJoin(patientPackages, eq(patientPackages.id, ledgerEntries.patientPackageId))
    .leftJoin(packages, eq(packages.id, patientPackages.packageId))
    .leftJoin(treatmentPlanItems, eq(treatmentPlanItems.id, ledgerEntries.treatmentPlanItemId))
    .leftJoin(treatmentPlans, eq(treatmentPlans.id, treatmentPlanItems.planId))
    .where(
      and(
        eq(ledgerEntries.organizationId, actor.organizationId),
        eq(ledgerEntries.type, "payment"),
        gte(ledgerEntries.createdAt, from),
        lt(ledgerEntries.createdAt, to),
      ),
    );
}

export function paymentDepartment(row: {
  departmentKind: DepartmentKind | null;
  packageKind: DepartmentKind | null;
  planKind: DepartmentKind | null;
}) {
  return row.departmentKind ?? row.packageKind ?? row.planKind ?? "unallocated";
}

export async function listBookablePackages(actor: Actor) {
  const db = await getDb();
  return db
    .select({
      id: patientPackages.id,
      patientId: patientPackages.patientId,
      name: packages.name,
      departmentKind: packages.departmentKind,
      totalSessions: patientPackages.totalSessions,
      serviceId: packages.serviceId,
      durationMinutes: services.durationMinutes,
    })
    .from(patientPackages)
    .innerJoin(packages, eq(packages.id, patientPackages.packageId))
    .innerJoin(services, eq(services.id, packages.serviceId))
    .innerJoin(patients, eq(patients.id, patientPackages.patientId))
    .where(eq(patients.organizationId, actor.organizationId));
}

export async function listPatientPackages(actor: Actor, patientId: string) {
  const db = await getDb();
  return db
    .select({
      id: patientPackages.id,
      name: packages.name,
      departmentKind: packages.departmentKind,
      totalSessions: patientPackages.totalSessions,
      priceMinor: patientPackages.priceMinor,
      serviceId: packages.serviceId,
      durationMinutes: services.durationMinutes,
      soldAt: patientPackages.soldAt,
    })
    .from(patientPackages)
    .innerJoin(packages, eq(packages.id, patientPackages.packageId))
    .innerJoin(services, eq(services.id, packages.serviceId))
    .innerJoin(patients, eq(patients.id, patientPackages.patientId))
    .where(and(eq(patientPackages.patientId, patientId), eq(patients.organizationId, actor.organizationId)))
    .orderBy(asc(patientPackages.soldAt), asc(patientPackages.id));
}
