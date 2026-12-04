"use server";

import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getActor } from "@/lib/auth";
import type { ActionState } from "@/server/action-state";
import { deleteExpense, saveExpense } from "@/server/expenses";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const field = (formData: FormData, name: string) => String(formData.get(name) || "");

/** Back to the revenue page, on the period that was being looked at. */
async function back(formData: FormData): Promise<ActionState> {
  const from = field(formData, "from");
  const to = field(formData, "to");
  const locale = await getLocale();
  revalidatePath("/", "layout");
  redirect({ href: DAY.test(from) && DAY.test(to) ? `/revenue?from=${from}&to=${to}` : "/revenue", locale });
  return null;
}

export async function saveExpenseAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const result = await saveExpense(actor, {
    id: field(formData, "expenseId") || undefined,
    clinicId: field(formData, "clinicId"),
    spentOn: field(formData, "spentOn"),
    category: field(formData, "category"),
    description: field(formData, "description"),
    supplier: field(formData, "supplier"),
    amount: field(formData, "amount"),
  });
  if ("error" in result) return result;
  return back(formData);
}

export async function deleteExpenseAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const result = await deleteExpense(actor, field(formData, "expenseId"));
  if ("error" in result) return result;
  return back(formData);
}
