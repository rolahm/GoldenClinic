import type { Access } from "@/lib/permissions";

export const LAB_WORK_TYPES = ["crown", "lumineer", "denture", "bridge"] as const;
export type LabWorkType = (typeof LAB_WORK_TYPES)[number];

/** The stations of a lab order, in the order work normally passes through them. */
export const LAB_STATUSES = [
  "new",
  "sent_to_lab",
  "in_production",
  "ready_for_try_in",
  "ready_for_delivery",
  "delivered",
  "cancelled",
] as const;
export type LabStatus = (typeof LAB_STATUSES)[number];

/** Statuses of an order that is finished, one way or the other. */
export const LAB_CLOSED: LabStatus[] = ["delivered", "cancelled"];
/** Back from the lab and waiting on the clinic. */
export const LAB_READY: LabStatus[] = ["ready_for_try_in", "ready_for_delivery"];
/** Out at the lab. */
export const LAB_AWAY: LabStatus[] = ["sent_to_lab", "in_production"];

export function isLabStatus(value: unknown): value is LabStatus {
  return LAB_STATUSES.includes(value as LabStatus);
}

export function isLabWorkType(value: unknown): value is LabWorkType {
  return LAB_WORK_TYPES.includes(value as LabWorkType);
}

/** Order number as staff read and say it. */
export function labOrderCode(orderNumber: number) {
  return `LAB-${String(orderNumber).padStart(5, "0")}`;
}

/** Still at the lab after the day it was expected back. */
export function isLabOverdue(order: { status: LabStatus; expectedAt: string | null }, today: string) {
  return LAB_AWAY.includes(order.status) && order.expectedAt !== null && order.expectedAt < today;
}

/** Owner, lab coordinator and front desk see the lab orders; so do dentists, for their own patients. */
export function canSeeLab(access: Access) {
  return seesAllLabOrders(access) || access.treats.includes("dental");
}

/** A dentist sees only the orders of their own patients; the others see every order. */
export function seesAllLabOrders(access: Access) {
  return access.role === "owner" || access.role === "lab_coordinator" || access.role === "secretary";
}

/** Changing the status of an order and its details. */
export function canUpdateLab(access: Access) {
  return access.role === "owner" || access.role === "lab_coordinator";
}

/** Opening a new order: whoever runs the lab work, and a dentist for their own patient. */
export function canCreateLabOrder(access: Access) {
  return canUpdateLab(access) || (access.role === "clinician" && access.treats.includes("dental"));
}
