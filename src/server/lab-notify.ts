import "server-only";

import type { LabStatus, LabWorkType } from "@/lib/lab";

/** Everything an outside channel needs to tell someone about one lab order event. */
export type LabEvent = {
  eventId: string;
  organizationId: string;
  clinicId: string;
  orderId: string;
  /** Order number as staff read it, such as LAB-00012. */
  orderCode: string;
  workType: LabWorkType;
  labName: string;
  expectedAt: string | null;
  patient: { id: string; name: string; phone: string };
  /** The dentist the work is for. */
  clinician: { userId: string; name: string };
  /** Null when the event is the order being created. */
  fromStatus: LabStatus | null;
  toStatus: LabStatus;
  note: string;
  changedBy: { userId: string; name: string };
  at: Date;
};

/**
 * Hook for messages that leave the system. It is called once for every lab
 * order event, after the event is saved and the in-system notifications are
 * written. Empty for now: connect n8n or the WhatsApp Business API here and
 * nothing else has to change. A failure in here never undoes the event.
 */
export async function notifyLabEvent(event: LabEvent): Promise<void> {
  void event;
}
