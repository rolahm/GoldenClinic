import "server-only";

import { connection } from "next/server";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { redirect } from "@/i18n/navigation";
import { getLocale } from "next-intl/server";
import { getDb } from "@/db";
import {
  clinicAssignments,
  clinicianProfiles,
  clinics,
  memberships,
  organizations,
  users,
} from "@/db/schema";
import { departmentsTreated, type DepartmentKind, type Role } from "@/lib/permissions";

export type ClinicOption = {
  id: string;
  name: string;
  timezone: string;
};

export type Actor = {
  userId: string;
  name: string;
  email: string;
  membershipId: string;
  organizationId: string;
  organizationName: string;
  /** Logo shown instead of the default mark; null when none is set. */
  organizationLogoUrl: string | null;
  currency: string;
  role: Role;
  /** Main department of someone who treats patients, else null. */
  departmentKind: DepartmentKind | null;
  treats: DepartmentKind[];
  seesMoney: boolean;
  seesRevenue: boolean;
  displayTitle: string;
  clinics: ClinicOption[];
  activeClinic: ClinicOption;
};

const CLINIC_COOKIE = "gc_clinic";
const DEV_COOKIE = "gc_dev_user";

export function clerkConfigured() {
  return Boolean(
    process.env.CLERK_SECRET_KEY && process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
  );
}

export function allowsDevLogin() {
  return process.env.NODE_ENV !== "production" && !clerkConfigured();
}

export function ownerEmail() {
  const fromEnv = process.env.OWNER_EMAIL?.trim().toLowerCase();
  if (fromEnv) return fromEnv;
  if (process.env.NODE_ENV !== "production") return "owner@golden.clinic";
  return null;
}

async function goSignIn(error?: string) {
  const locale = await getLocale();
  redirect({
    href: error ? `/sign-in?error=${error}` : "/sign-in",
    locale,
  });
}

async function resolveUserId() {
  if (clerkConfigured()) {
    const { auth, currentUser } = await import("@clerk/nextjs/server");
    const session = await auth();
    if (!session.userId) return null;
    const db = await getDb();
    const byClerk = await db
      .select()
      .from(users)
      .where(eq(users.clerkUserId, session.userId))
      .limit(1);
    if (byClerk[0]) return byClerk[0].id;

    const clerkUser = await currentUser();
    const email = clerkUser?.emailAddresses[0]?.emailAddress?.toLowerCase();
    if (!email) return null;
    const byEmail = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (byEmail[0]) {
      await db
        .update(users)
        .set({
          clerkUserId: session.userId,
          name: clerkUser?.fullName || byEmail[0].name,
        })
        .where(eq(users.id, byEmail[0].id));
      return byEmail[0].id;
    }

    const owner = ownerEmail();
    if (!owner || email !== owner) return null;
    const org = await db
      .select()
      .from(organizations)
      .where(eq(organizations.slug, "golden"))
      .limit(1);
    if (!org[0]) return null;
    const userId = crypto.randomUUID();
    const organizationId = org[0].id;
    const clerkUserId = session.userId;
    // The first page after signing in sends several requests together; only one of them creates the owner.
    const created = await db.transaction(async (tx) => {
      const added = await tx
        .insert(users)
        .values({ id: userId, clerkUserId, email, name: clerkUser?.fullName || email })
        .onConflictDoNothing()
        .returning({ id: users.id });
      if (!added[0]) return null;
      await tx.insert(memberships).values({ id: crypto.randomUUID(), userId, organizationId, role: "owner" });
      return userId;
    });
    if (created) return created;
    const winner = await db.select({ id: users.id }).from(users).where(eq(users.clerkUserId, clerkUserId)).limit(1);
    return winner[0]?.id ?? null;
  }

  if (!allowsDevLogin()) return null;
  const jar = await cookies();
  return jar.get(DEV_COOKIE)?.value ?? null;
}

export async function getActor(): Promise<Actor> {
  await connection();
  const userId = await resolveUserId();
  if (!userId) await goSignIn();

  const db = await getDb();
  const user = await db.select().from(users).where(eq(users.id, userId!)).limit(1);
  const membership = user[0]
    ? await db
        .select()
        .from(memberships)
        .where(eq(memberships.userId, user[0].id))
        .limit(1)
    : [];
  if (!user[0] || !membership[0]) await goSignIn("forbidden");

  const org = await db
    .select()
    .from(organizations)
    .where(eq(organizations.id, membership[0]!.organizationId))
    .limit(1);
  const profile = await db
    .select()
    .from(clinicianProfiles)
    .where(eq(clinicianProfiles.membershipId, membership[0]!.id))
    .limit(1);

  const orgClinics = await db
    .select({
      id: clinics.id,
      name: clinics.name,
      timezone: clinics.timezone,
    })
    .from(clinics)
    .where(eq(clinics.organizationId, membership[0]!.organizationId));

  let allowed = orgClinics;
  if (membership[0]!.role !== "owner") {
    const assignments = await db
      .select({ clinicId: clinicAssignments.clinicId })
      .from(clinicAssignments)
      .where(eq(clinicAssignments.membershipId, membership[0]!.id));
    const ids = new Set(assignments.map((row) => row.clinicId));
    allowed = orgClinics.filter((clinic) => ids.has(clinic.id));
  }

  if (!org[0] || allowed.length === 0) await goSignIn("no_clinic");

  const jar = await cookies();
  const requested = jar.get(CLINIC_COOKIE)?.value;
  const activeClinic = allowed.find((clinic) => clinic.id === requested) ?? allowed[0]!;

  return {
    userId: user[0]!.id,
    name: user[0]!.name,
    email: user[0]!.email,
    membershipId: membership[0]!.id,
    organizationId: org[0]!.id,
    organizationName: org[0]!.name,
    organizationLogoUrl: org[0]!.logoUrl || null,
    currency: org[0]!.currency,
    role: membership[0]!.role,
    departmentKind: profile[0]?.departmentKind ?? null,
    treats: departmentsTreated(profile[0]?.departmentKind ?? null, profile[0]?.treatsBoth ?? false),
    seesMoney: membership[0]!.seesMoney,
    seesRevenue: membership[0]!.seesRevenue,
    displayTitle: profile[0]?.displayTitle ?? "",
    clinics: allowed,
    activeClinic,
  };
}

export async function setActiveClinic(clinicId: string) {
  const actor = await getActor();
  if (!actor.clinics.some((clinic) => clinic.id === clinicId)) return;
  const jar = await cookies();
  jar.set(CLINIC_COOKIE, clinicId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
  });
}

export async function setDevUser(userId: string) {
  if (!allowsDevLogin()) return false;
  const db = await getDb();
  const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user[0]) return false;
  const jar = await cookies();
  jar.set(DEV_COOKIE, userId, { httpOnly: true, sameSite: "lax", path: "/" });
  return true;
}

export async function clearDevUser() {
  const jar = await cookies();
  jar.delete(DEV_COOKIE);
}

export { CLINIC_COOKIE, DEV_COOKIE };
