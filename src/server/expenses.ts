import "server-only";

import { and, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { expenses, users } from "@/db/schema";
import type { Actor } from "@/lib/auth";
import { isExpenseCategory } from "@/lib/expenses";
import { majorToMinor } from "@/lib/money";
import { canSeeRevenue } from "@/lib/permissions";
import { fail } from "@/server/action-state";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Expenses of the actor's branches paid between two days (both included), newest first. */
export async function listExpenses(actor: Actor, from: string, to: string) {
  if (!canSeeRevenue(actor) || !DAY.test(from) || !DAY.test(to) || actor.clinics.length === 0) return [];
  const db = await getDb();
  return db
    .select({
      id: expenses.id,
      clinicId: expenses.clinicId,
      spentOn: expenses.spentOn,
      category: expenses.category,
      description: expenses.description,
      supplier: expenses.supplier,
      amountMinor: expenses.amountMinor,
      createdByName: users.name,
    })
    .from(expenses)
    .leftJoin(users, eq(users.id, expenses.createdBy))
    .where(
      and(
        eq(expenses.organizationId, actor.organizationId),
        inArray(expenses.clinicId, actor.clinics.map((clinic) => clinic.id)),
        gte(expenses.spentOn, from),
        lte(expenses.spentOn, to),
      ),
    )
    .orderBy(desc(expenses.spentOn), desc(expenses.createdAt));
}

export type ExpenseInput = {
  /** Set to change an expense that is already written down. */
  id?: string;
  clinicId: string;
  spentOn: string;
  category: string;
  description: string;
  supplier: string;
  amount: string;
};

/** Writes down an expense, or corrects one. */
export async function saveExpense(actor: Actor, input: ExpenseInput) {
  if (!canSeeRevenue(actor)) return fail("forbidden");
  const description = input.description.trim();
  if (!description || !input.amount.trim() || !input.spentOn) return fail("missing");
  const amountMinor = majorToMinor(input.amount);
  if (amountMinor === null || amountMinor === 0) return fail("invalid");
  if (!DAY.test(input.spentOn) || !isExpenseCategory(input.category)) return fail("invalid");
  if (!actor.clinics.some((clinic) => clinic.id === input.clinicId)) return fail("no_clinic");
  if (input.id && !UUID.test(input.id)) return fail("not_found");

  const db = await getDb();
  const values = {
    clinicId: input.clinicId,
    spentOn: input.spentOn,
    category: input.category,
    description,
    supplier: input.supplier.trim(),
    amountMinor,
  };
  if (input.id) {
    const changed = await db
      .update(expenses)
      .set(values)
      .where(and(eq(expenses.id, input.id), eq(expenses.organizationId, actor.organizationId)))
      .returning({ id: expenses.id });
    return changed[0] ? { ok: true as const } : fail("not_found");
  }
  await db.insert(expenses).values({ ...values, organizationId: actor.organizationId, createdBy: actor.userId });
  return { ok: true as const };
}

export async function deleteExpense(actor: Actor, id: string) {
  if (!canSeeRevenue(actor)) return fail("forbidden");
  if (!UUID.test(id)) return fail("not_found");
  const db = await getDb();
  const removed = await db
    .delete(expenses)
    .where(and(eq(expenses.id, id), eq(expenses.organizationId, actor.organizationId)))
    .returning({ id: expenses.id });
  return removed[0] ? { ok: true as const } : fail("not_found");
}
