import { and, eq, gte, inArray, lt } from "drizzle-orm";
import { getDb } from "@/db";
import { appointments, clinics } from "@/db/schema";
import { addDays, dayWindow, todayInZone } from "@/lib/time";
import { notifyAppointment, whatsappConfigured } from "@/server/whatsapp";

/** Sends tomorrow's appointment reminders; the log keeps any from going twice. */
export async function GET(request: Request) {
  if (process.env.NODE_ENV === "production") {
    const secret = process.env.CRON_SECRET;
    if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
      return new Response(null, { status: 401 });
    }
  }
  if (!whatsappConfigured()) return Response.json({ reminders: 0, note: "whatsapp_off" });

  const db = await getDb();
  const branches = await db.select({ id: clinics.id, timezone: clinics.timezone }).from(clinics);
  const ids: string[] = [];
  for (const branch of branches) {
    const window = dayWindow(addDays(todayInZone(branch.timezone), 1), branch.timezone);
    if (!window) continue;
    const rows = await db
      .select({ id: appointments.id })
      .from(appointments)
      .where(
        and(
          eq(appointments.clinicId, branch.id),
          gte(appointments.startsAt, window.start),
          lt(appointments.startsAt, window.end),
          inArray(appointments.status, ["confirmed"]),
        ),
      );
    ids.push(...rows.map((row) => row.id));
  }
  for (const id of ids) await notifyAppointment(id, "appointment_reminder");
  return Response.json({ reminders: ids.length });
}
