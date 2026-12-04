"use server";

import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getActor } from "@/lib/auth";
import type { ActionState } from "@/server/action-state";
import { createLabOrder, setLabOrderStatus, updateLabOrder } from "@/server/lab";
import { markNotificationsRead } from "@/server/notifications";

async function settle(path: string): Promise<ActionState> {
  const locale = await getLocale();
  revalidatePath("/", "layout");
  redirect({ href: path, locale });
  return null;
}

const field = (formData: FormData, name: string) => String(formData.get(name) || "");

export async function createLabOrderAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const result = await createLabOrder(actor, {
    patientId: field(formData, "patientId"),
    clinicianMembershipId: field(formData, "clinicianMembershipId"),
    workType: field(formData, "workType"),
    labName: field(formData, "labName"),
    sentAt: field(formData, "sentAt"),
    expectedAt: field(formData, "expectedAt"),
    notes: field(formData, "notes"),
  });
  if ("error" in result) return result;
  return settle(`/lab/${result.id}`);
}

export async function updateLabOrderAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const id = field(formData, "labOrderId");
  const result = await updateLabOrder(actor, id, {
    workType: field(formData, "workType"),
    labName: field(formData, "labName"),
    sentAt: field(formData, "sentAt"),
    expectedAt: field(formData, "expectedAt"),
    notes: field(formData, "notes"),
  });
  if ("error" in result) return result;
  return settle(`/lab/${id}`);
}

export async function labStatusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const id = field(formData, "labOrderId");
  const result = await setLabOrderStatus(actor, id, field(formData, "status"), field(formData, "note"));
  if ("error" in result) return result;
  return settle(`/lab/${id}`);
}

/** Marks one notification as seen, or all of the actor's when no id is sent. */
export async function readNotificationsAction(formData: FormData) {
  const actor = await getActor();
  const id = field(formData, "notificationId");
  await markNotificationsRead(actor, id ? [id] : undefined);
  await settle("/notifications");
}
