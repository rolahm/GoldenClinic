import "server-only";

import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  clinicAssignments,
  clinicianProfiles,
  clinics,
  memberships,
  users,
} from "@/db/schema";
import { allowsDevLogin, type Actor } from "@/lib/auth";
import { canManageStaff, type DepartmentKind, type Role } from "@/lib/permissions";
import { isStaffColor, nextStaffColor } from "@/lib/colors";
import { fail, type ErrorCode } from "@/server/action-state";

function isUniqueViolation(error: unknown) {
  if (typeof error !== "object" || error === null) return false;
  const message = "message" in error ? String(error.message) : "";
  const code = "code" in error ? String(error.code) : "";
  return code === "23505" || message.toLowerCase().includes("unique");
}

export async function listStaff(actor: Actor) {
  const db = await getDb();
  const people = await db
    .select({
      membershipId: memberships.id,
      userId: users.id,
      name: users.name,
      email: users.email,
      role: memberships.role,
      seesMoney: memberships.seesMoney,
      seesRevenue: memberships.seesRevenue,
      departmentKind: clinicianProfiles.departmentKind,
      treatsBoth: clinicianProfiles.treatsBoth,
      displayTitle: clinicianProfiles.displayTitle,
      color: clinicianProfiles.color,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .leftJoin(clinicianProfiles, eq(clinicianProfiles.membershipId, memberships.id))
    .where(eq(memberships.organizationId, actor.organizationId))
    .orderBy(asc(users.name));
  const links = await db
    .select({
      membershipId: clinicAssignments.membershipId,
      clinicId: clinicAssignments.clinicId,
    })
    .from(clinicAssignments)
    .innerJoin(memberships, eq(memberships.id, clinicAssignments.membershipId))
    .where(eq(memberships.organizationId, actor.organizationId));
  return people.map((person) => ({
    ...person,
    clinicIds: links.filter((link) => link.membershipId === person.membershipId).map((link) => link.clinicId),
  }));
}

export async function listDevAccounts() {
  if (!allowsDevLogin()) return [];
  const db = await getDb();
  const accounts = await db
    .select({
      userId: users.id,
      name: users.name,
      email: users.email,
      role: memberships.role,
      departmentKind: clinicianProfiles.departmentKind,
    })
    .from(users)
    .innerJoin(memberships, eq(memberships.userId, users.id))
    .leftJoin(clinicianProfiles, eq(clinicianProfiles.membershipId, memberships.id))
    .orderBy(asc(users.name));
  // Owner first, then the front desk, then the people who treat.
  const order = ["owner", "secretary", "clinician", "lab_coordinator"];
  return accounts.sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role));
}

export type StaffInput = {
  name: string;
  email: string;
  role: Role;
  clinicIds: string[];
  /** Main department of someone who treats patients; empty for desk-only staff. */
  departmentKind: DepartmentKind | "";
  treatsBoth: boolean;
  displayTitle: string;
  /** Calendar color key; anything else means "pick a free one". */
  color: string;
  seesMoney: boolean;
  seesRevenue: boolean;
};

function checkStaff(actor: Actor, input: StaffInput): ErrorCode | null {
  if (!input.name.trim() || !input.email.includes("@")) return "invalid";
  if (input.role === "clinician" && !input.departmentKind) return "wrong_department";
  if (input.role !== "owner" && input.clinicIds.length === 0) return "no_clinic";
  const allowed = new Set(actor.clinics.map((clinic) => clinic.id));
  if (input.clinicIds.some((id) => !allowed.has(id))) return "forbidden";
  return null;
}

/** Branches and the treating profile are replaced as a whole on every save. */
async function writeStaffLinks(organizationId: string, membershipId: string, input: StaffInput) {
  const db = await getDb();
  await db.delete(clinicAssignments).where(eq(clinicAssignments.membershipId, membershipId));
  if (input.clinicIds.length > 0) {
    await db.insert(clinicAssignments).values(input.clinicIds.map((clinicId) => ({ membershipId, clinicId })));
  }
  await db.delete(clinicianProfiles).where(eq(clinicianProfiles.membershipId, membershipId));
  if (input.role !== "secretary" && input.role !== "lab_coordinator" && input.departmentKind) {
    let color = input.color;
    if (!isStaffColor(color)) {
      const taken = await db
        .select({ color: clinicianProfiles.color })
        .from(clinicianProfiles)
        .innerJoin(memberships, eq(memberships.id, clinicianProfiles.membershipId))
        .where(eq(memberships.organizationId, organizationId));
      color = nextStaffColor(taken.map((row) => row.color));
    }
    await db.insert(clinicianProfiles).values({
      membershipId,
      departmentKind: input.departmentKind,
      treatsBoth: input.treatsBoth,
      displayTitle: input.displayTitle.trim(),
      color,
    });
  }
}

export async function addStaff(actor: Actor, input: StaffInput): Promise<{ id: string } | { error: ErrorCode }> {
  if (!canManageStaff(actor)) return fail("forbidden");
  const problem = checkStaff(actor, input);
  if (problem) return fail(problem);

  const db = await getDb();
  const userId = crypto.randomUUID();
  const membershipId = crypto.randomUUID();
  try {
    await db.insert(users).values({ id: userId, name: input.name.trim(), email: input.email.trim().toLowerCase() });
  } catch (error) {
    if (isUniqueViolation(error)) return fail("email_taken");
    throw error;
  }
  await db.insert(memberships).values({
    id: membershipId,
    userId,
    organizationId: actor.organizationId,
    role: input.role,
    seesMoney: input.role === "owner" || input.seesMoney,
    seesRevenue: input.role === "owner" || input.seesRevenue,
  });
  await writeStaffLinks(actor.organizationId, membershipId, input);
  return { id: membershipId };
}

export async function updateStaff(
  actor: Actor,
  membershipId: string,
  input: StaffInput,
): Promise<{ id: string } | { error: ErrorCode }> {
  if (!canManageStaff(actor)) return fail("forbidden");
  const problem = checkStaff(actor, input);
  if (problem) return fail(problem);
  // Whoever is saving stays an owner, so the clinic always has one.
  if (membershipId === actor.membershipId && input.role !== "owner") return fail("keep_owner");

  const db = await getDb();
  const found = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.id, membershipId), eq(memberships.organizationId, actor.organizationId)))
    .limit(1);
  if (!found[0]) return fail("not_found");
  try {
    await db
      .update(users)
      .set({ name: input.name.trim(), email: input.email.trim().toLowerCase() })
      .where(eq(users.id, found[0].userId));
  } catch (error) {
    if (isUniqueViolation(error)) return fail("email_taken");
    throw error;
  }
  await db
    .update(memberships)
    .set({
      role: input.role,
      seesMoney: input.role === "owner" || input.seesMoney,
      seesRevenue: input.role === "owner" || input.seesRevenue,
    })
    .where(eq(memberships.id, membershipId));
  await writeStaffLinks(actor.organizationId, membershipId, input);
  return { id: membershipId };
}

export async function renameClinic(actor: Actor, clinicId: string, name: string) {
  if (!canManageStaff(actor)) return fail("forbidden");
  const trimmed = name.trim();
  if (!trimmed) return fail("missing");
  if (!actor.clinics.some((clinic) => clinic.id === clinicId)) return fail("forbidden");
  const db = await getDb();
  try {
    await db.update(clinics).set({ name: trimmed }).where(eq(clinics.id, clinicId));
  } catch (error) {
    if (isUniqueViolation(error)) return fail("invalid");
    throw error;
  }
  return { ok: true as const };
}
