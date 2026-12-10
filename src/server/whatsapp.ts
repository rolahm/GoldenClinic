import "server-only";

import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { appointments, clinics, organizations, patients, waMessages } from "@/db/schema";
import { toDatetimeLocalValue } from "@/lib/time";

const GRAPH = "https://graph.facebook.com/v25.0";

export type WaTemplate = "appointment_set" | "appointment_reminder";

export function whatsappConfigured() {
  return Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

/** The 972 form the Cloud API wants; empty when the number cannot be messaged. */
function waTo(phone: string) {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = `972${digits.slice(1)}`;
  // The seeded demo patients (05255501xx) carry invented numbers: never message them.
  if (digits.startsWith("9725255501")) return "";
  return digits.length >= 11 && digits.length <= 15 ? digits : "";
}

async function sendTemplate(to: string, template: WaTemplate, params: string[]) {
  const response = await fetch(`${GRAPH}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: {
        name: template,
        language: { code: "ar" },
        components: [
          { type: "body", parameters: params.map((text) => ({ type: "text", text })) },
        ],
      },
    }),
    signal: AbortSignal.timeout(8000),
  });
  const body = (await response.json().catch(() => ({}))) as {
    messages?: { id: string }[];
    error?: { message?: string };
  };
  if (!response.ok) throw new Error(body.error?.message || `HTTP ${response.status}`);
  return body.messages?.[0]?.id || "";
}

/**
 * Sends this appointment's template message once and logs it. Already sent for
 * this appointment time, number unusable, WhatsApp off, or the appointment
 * cancelled: does nothing. Never throws: booking must not fail over a message.
 */
export async function notifyAppointment(appointmentId: string, template: WaTemplate) {
  try {
    if (!whatsappConfigured()) return;
    const db = await getDb();
    const rows = await db
      .select({
        startsAt: appointments.startsAt,
        status: appointments.status,
        organizationId: appointments.organizationId,
        patientName: patients.fullName,
        phone: patients.phone,
        orgName: organizations.name,
        timezone: clinics.timezone,
      })
      .from(appointments)
      .innerJoin(patients, eq(patients.id, appointments.patientId))
      .innerJoin(organizations, eq(organizations.id, appointments.organizationId))
      .innerJoin(clinics, eq(clinics.id, appointments.clinicId))
      .where(eq(appointments.id, appointmentId))
      .limit(1);
    const row = rows[0];
    if (!row || row.status === "cancelled") return;
    const to = waTo(row.phone);
    if (!to) return;

    const sent = await db
      .select({ id: waMessages.id })
      .from(waMessages)
      .where(
        and(
          eq(waMessages.appointmentId, appointmentId),
          eq(waMessages.template, template),
          eq(waMessages.startsAt, row.startsAt),
          eq(waMessages.status, "sent"),
        ),
      )
      .limit(1);
    if (sent[0]) return;

    const local = toDatetimeLocalValue(row.startsAt, row.timezone);
    const [year, month, day] = local.slice(0, 10).split("-");
    const params = [row.patientName, row.orgName, `${day}/${month}/${year}`, local.slice(11)];

    let status: "sent" | "failed" = "sent";
    let error = "";
    let waMessageId = "";
    try {
      waMessageId = await sendTemplate(to, template, params);
    } catch (problem) {
      status = "failed";
      error = (problem instanceof Error ? problem.message : "failed").slice(0, 500);
    }
    await db.insert(waMessages).values({
      organizationId: row.organizationId,
      appointmentId,
      template,
      startsAt: row.startsAt,
      toPhone: to,
      status,
      error,
      waMessageId,
    });
    if (status === "failed") console.error(`WhatsApp ${template} failed:`, error);
  } catch (problem) {
    console.error("WhatsApp notify failed:", problem);
  }
}
