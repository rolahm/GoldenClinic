import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { patientPhotos, patients } from "@/db/schema";
import { getActor } from "@/lib/auth";
import { readStoredImage } from "@/lib/photos";
import { accessPatient } from "@/server/patients";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const actor = await getActor();
  const db = await getDb();
  const rows = await db.select().from(patientPhotos).where(eq(patientPhotos.id, id)).limit(1);
  const photo = rows[0];
  if (!photo) return new Response(null, { status: 404 });
  const patient = await db.select().from(patients).where(eq(patients.id, photo.patientId)).limit(1);
  if (!patient[0] || patient[0].organizationId !== actor.organizationId) {
    return new Response(null, { status: 404 });
  }
  const allowed = await accessPatient(actor, photo.patientId);
  if (!allowed) return new Response(null, { status: 404 });
  const file = await readStoredImage(photo.storage, photo.pathname, photo.contentType);
  if (!file) return new Response(null, { status: 404 });
  if ("bytes" in file) {
    return new Response(file.bytes, {
      headers: {
        "Content-Type": file.contentType,
        "Cache-Control": "private, no-store",
      },
    });
  }
  return new Response(file.stream, {
    headers: {
      "Content-Type": file.contentType,
      "Cache-Control": "private, no-store",
    },
  });
}
