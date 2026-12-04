import "server-only";

import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { appointments, patientPhotos, patients } from "@/db/schema";
import type { Actor } from "@/lib/auth";
import { canManageFrontDesk } from "@/lib/permissions";
import { fail, type ErrorCode } from "@/server/action-state";

export type PatientInput = {
  fullName: string;
  phone: string;
  nationalId: string;
  birthDate: string;
  gender: "" | "female" | "male" | "unspecified";
  notes: string;
};

function clean(input: PatientInput) {
  const fullName = input.fullName.trim();
  const phone = input.phone.trim();
  if (!fullName || !phone) return null;
  const gender = input.gender === "" ? null : input.gender;
  return {
    fullName,
    phone,
    nationalId: input.nationalId.trim(),
    birthDate: input.birthDate.trim() || null,
    gender,
    notes: input.notes.trim(),
  };
}

function isUniqueViolation(error: unknown) {
  if (typeof error !== "object" || error === null) return false;
  const code = "code" in error ? String(error.code) : "";
  const message = "message" in error ? String(error.message) : "";
  return code === "23505" || message.toLowerCase().includes("unique") || message.includes("patients_org_phone");
}

export async function accessPatient(actor: Actor, patientId: string) {
  const db = await getDb();
  const rows = await db
    .select()
    .from(patients)
    .where(and(eq(patients.id, patientId), eq(patients.organizationId, actor.organizationId)))
    .limit(1);
  const patient = rows[0];
  if (!patient) return null;
  if (actor.role !== "clinician") return patient;
  const visit = await db
    .select({ id: appointments.id })
    .from(appointments)
    .where(
      and(
        eq(appointments.patientId, patientId),
        eq(appointments.clinicianMembershipId, actor.membershipId),
      ),
    )
    .limit(1);
  return visit[0] ? patient : null;
}

export async function listPatients(actor: Actor, query: string) {
  const db = await getDb();
  const needle = query.trim();
  const search = needle
    ? or(ilike(patients.fullName, `%${needle}%`), ilike(patients.phone, `%${needle}%`))
    : undefined;
  if (actor.role === "clinician") {
    return db
      .selectDistinct({
        id: patients.id,
        fullName: patients.fullName,
        phone: patients.phone,
        nationalId: patients.nationalId,
        createdAt: patients.createdAt,
      })
      .from(patients)
      .innerJoin(appointments, eq(appointments.patientId, patients.id))
      .where(
        and(
          eq(patients.organizationId, actor.organizationId),
          eq(appointments.clinicianMembershipId, actor.membershipId),
          search,
        ),
      )
      .orderBy(desc(patients.createdAt));
  }
  return db
    .select({
      id: patients.id,
      fullName: patients.fullName,
      phone: patients.phone,
      nationalId: patients.nationalId,
      createdAt: patients.createdAt,
    })
    .from(patients)
    .where(and(eq(patients.organizationId, actor.organizationId), search))
    .orderBy(desc(patients.createdAt));
}

export async function savePatient(
  actor: Actor,
  input: PatientInput,
  patientId?: string,
): Promise<{ id: string } | { error: ErrorCode }> {
  if (!canManageFrontDesk(actor)) return fail("forbidden");
  const value = clean(input);
  if (!value) return fail("missing");
  const db = await getDb();
  try {
    if (patientId) {
      const existing = await accessPatient(actor, patientId);
      if (!existing) return fail("not_found");
      await db.update(patients).set(value).where(eq(patients.id, patientId));
      return { id: patientId };
    }
    const id = crypto.randomUUID();
    await db.insert(patients).values({
      id,
      organizationId: actor.organizationId,
      ...value,
    });
    return { id };
  } catch (error) {
    if (isUniqueViolation(error)) return fail("phone_taken");
    throw error;
  }
}

export async function listPatientOptions(actor: Actor) {
  const db = await getDb();
  return db
    .select({ id: patients.id, fullName: patients.fullName, phone: patients.phone })
    .from(patients)
    .where(eq(patients.organizationId, actor.organizationId))
    .orderBy(patients.fullName);
}

export async function listPhotos(patientId: string) {
  const db = await getDb();
  return db
    .select()
    .from(patientPhotos)
    .where(eq(patientPhotos.patientId, patientId))
    .orderBy(desc(patientPhotos.createdAt));
}

export async function patientCount(actor: Actor) {
  const db = await getDb();
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(patients)
    .where(eq(patients.organizationId, actor.organizationId));
  return rows[0]?.count ?? 0;
}
