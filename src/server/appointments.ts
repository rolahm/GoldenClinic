import "server-only";

import { and, asc, eq, gt, gte, inArray, lt, ne, sql } from "drizzle-orm";
import { getDb, type AppDatabase } from "@/db";
import {
  appointments,
  clinicAssignments,
  clinicianProfiles,
  clinics,
  departments,
  ledgerEntries,
  memberships,
  patientPackages,
  packages,
  patients,
  rooms,
  services,
  users,
} from "@/db/schema";
import type { Actor } from "@/lib/auth";
import { canManageFrontDesk, departmentsTreated, type DepartmentKind } from "@/lib/permissions";
import { staffColorKey } from "@/lib/colors";
import { sessionsRemaining } from "@/lib/money";
import type { Busy } from "@/lib/calendar";
import { dayWindow, formatTime, zonedLocalToUtc } from "@/lib/time";
import { fail, type ErrorCode } from "@/server/action-state";
import { visitPaidMinor } from "@/server/ledger";

const BLOCKING = ["confirmed", "postponed", "arrived"] as const;

export type AppointmentStatus =
  | "confirmed"
  | "postponed"
  | "arrived"
  | "no_show"
  | "cancelled";

async function withTx<T>(db: AppDatabase, run: (tx: AppDatabase) => Promise<T>) {
  if ("transaction" in db && typeof db.transaction === "function") {
    return db.transaction(async (tx) => run(tx as unknown as AppDatabase));
  }
  return run(db);
}

export async function arrivedCount(db: AppDatabase, patientPackageId: string) {
  const rows = await db
    .select({ id: appointments.id })
    .from(appointments)
    .where(
      and(
        eq(appointments.patientPackageId, patientPackageId),
        eq(appointments.status, "arrived"),
      ),
    );
  return rows.length;
}

/** Whether a clinician or a room already has a live appointment in this time span. */
async function overlaps(
  db: AppDatabase,
  who: { clinicianMembershipId: string } | { roomId: string },
  startsAt: Date,
  endsAt: Date,
  excludeId?: string,
) {
  const rows = await db
    .select({ id: appointments.id, status: appointments.status })
    .from(appointments)
    .where(
      and(
        "roomId" in who
          ? eq(appointments.roomId, who.roomId)
          : eq(appointments.clinicianMembershipId, who.clinicianMembershipId),
        lt(appointments.startsAt, endsAt),
        gt(appointments.endsAt, startsAt),
        excludeId ? ne(appointments.id, excludeId) : undefined,
      ),
    );
  return rows.some((row) => BLOCKING.includes(row.status as (typeof BLOCKING)[number]));
}

async function syncVisitCharge(
  db: AppDatabase,
  actor: Actor,
  appointment: {
    id: string;
    status: AppointmentStatus;
    patientId: string;
    clinicId: string;
    serviceId: string | null;
    patientPackageId: string | null;
    /** Price agreed for this visit; null charges the service's list price. */
    priceMinor: number | null;
    startsAt: Date;
  },
) {
  const existing = await db
    .select()
    .from(ledgerEntries)
    .where(
      and(
        eq(ledgerEntries.appointmentId, appointment.id),
        eq(ledgerEntries.source, "appointment"),
        eq(ledgerEntries.type, "charge"),
      ),
    );
  const shouldCharge =
    appointment.status === "arrived" && !appointment.patientPackageId && appointment.serviceId;
  if (!shouldCharge) {
    if (existing.length > 0) {
      await db
        .delete(ledgerEntries)
        .where(
          and(
            eq(ledgerEntries.appointmentId, appointment.id),
            eq(ledgerEntries.source, "appointment"),
          ),
        );
    }
    return;
  }
  if (existing.length > 0) return;
  const service = await db
    .select()
    .from(services)
    .where(eq(services.id, appointment.serviceId!))
    .limit(1);
  if (!service[0]) return;
  const amountMinor = appointment.priceMinor ?? service[0].priceMinor;
  // The charge is dated when the treatment took place, also when the arrival is recorded later.
  const now = new Date();
  await db.insert(ledgerEntries).values({
    id: crypto.randomUUID(),
    organizationId: actor.organizationId,
    clinicId: appointment.clinicId,
    patientId: appointment.patientId,
    type: "charge",
    amountMinor,
    listAmountMinor: amountMinor === service[0].priceMinor ? null : service[0].priceMinor,
    source: "appointment",
    appointmentId: appointment.id,
    note: service[0].name,
    createdBy: actor.userId,
    createdAt: appointment.startsAt < now ? appointment.startsAt : now,
  });
}

/** Everyone who treats patients, one row per branch they work in. */
export async function listClinicians(actor: Pick<Actor, "organizationId">) {
  const db = await getDb();
  const people = await db
    .select({
      membershipId: memberships.id,
      role: memberships.role,
      name: users.name,
      title: clinicianProfiles.displayTitle,
      departmentKind: clinicianProfiles.departmentKind,
      treatsBoth: clinicianProfiles.treatsBoth,
      color: clinicianProfiles.color,
    })
    .from(clinicianProfiles)
    .innerJoin(memberships, eq(memberships.id, clinicianProfiles.membershipId))
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.organizationId, actor.organizationId))
    .orderBy(asc(users.name));
  const links = await db
    .select({ membershipId: clinicAssignments.membershipId, clinicId: clinicAssignments.clinicId })
    .from(clinicAssignments)
    .innerJoin(memberships, eq(memberships.id, clinicAssignments.membershipId))
    .where(eq(memberships.organizationId, actor.organizationId));
  const branches = await db
    .select({ id: clinics.id })
    .from(clinics)
    .where(eq(clinics.organizationId, actor.organizationId));
  return people.flatMap((person) => {
    const assigned = links.filter((link) => link.membershipId === person.membershipId).map((link) => link.clinicId);
    // An owner who treats and has no branch picked is bookable in every branch.
    const clinicIds = person.role === "owner" && assigned.length === 0 ? branches.map((branch) => branch.id) : assigned;
    return clinicIds.map((clinicId) => ({
      membershipId: person.membershipId,
      name: person.name,
      title: person.title,
      departmentKind: person.departmentKind,
      treats: departmentsTreated(person.departmentKind, person.treatsBoth),
      color: staffColorKey(person.color, person.membershipId),
      clinicId,
    }));
  });
}

export async function listSchedule(
  actor: Actor,
  start: Date,
  end: Date,
  department?: DepartmentKind | "",
  clinicianMembershipId?: string,
) {
  const db = await getDb();
  const filters = [
    eq(appointments.organizationId, actor.organizationId),
    eq(appointments.clinicId, actor.activeClinic.id),
    gte(appointments.startsAt, start),
    lt(appointments.startsAt, end),
    ne(appointments.status, "cancelled"),
  ];
  if (actor.role === "clinician") {
    filters.push(eq(appointments.clinicianMembershipId, actor.membershipId));
  } else if (clinicianMembershipId) {
    filters.push(eq(appointments.clinicianMembershipId, clinicianMembershipId));
  }
  if (department) {
    filters.push(eq(departments.kind, department));
  }
  return db
    .select({
      id: appointments.id,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      status: appointments.status,
      notes: appointments.notes,
      patientId: patients.id,
      patientName: patients.fullName,
      patientPhone: patients.phone,
      clinicianMembershipId: appointments.clinicianMembershipId,
      clinicianName: users.name,
      clinicianColor: clinicianProfiles.color,
      departmentKind: departments.kind,
      serviceName: services.name,
      patientPackageId: appointments.patientPackageId,
      roomId: appointments.roomId,
      roomName: rooms.name,
    })
    .from(appointments)
    .innerJoin(patients, eq(patients.id, appointments.patientId))
    .innerJoin(departments, eq(departments.id, appointments.departmentId))
    .innerJoin(memberships, eq(memberships.id, appointments.clinicianMembershipId))
    .innerJoin(users, eq(users.id, memberships.userId))
    .leftJoin(services, eq(services.id, appointments.serviceId))
    .leftJoin(rooms, eq(rooms.id, appointments.roomId))
    .leftJoin(clinicianProfiles, eq(clinicianProfiles.membershipId, appointments.clinicianMembershipId))
    .where(and(...filters))
    .orderBy(asc(appointments.startsAt));
}

/**
 * When clinicians and rooms are taken on a day, as minutes of that day in the
 * branch's zone. A clinician can work in several branches, so every branch
 * counts. Carries no patient details.
 */
export async function listBusy(
  actor: { organizationId: string; activeClinic: { timezone: string } },
  day: string,
): Promise<Busy[] | null> {
  const zone = actor.activeClinic.timezone;
  const span = dayWindow(day, zone);
  if (!span) return null;
  const db = await getDb();
  const rows = await db
    .select({
      clinicianMembershipId: appointments.clinicianMembershipId,
      roomId: appointments.roomId,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
    })
    .from(appointments)
    .where(
      and(
        eq(appointments.organizationId, actor.organizationId),
        lt(appointments.startsAt, span.end),
        gt(appointments.endsAt, span.start),
        inArray(appointments.status, [...BLOCKING]),
      ),
    );
  const minutes = (at: Date) => {
    const clock = formatTime(at, zone);
    return Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
  };
  return rows.map((row) => ({
    clinicianMembershipId: row.clinicianMembershipId,
    roomId: row.roomId,
    from: row.startsAt < span.start ? 0 : minutes(row.startsAt),
    to: row.endsAt >= span.end ? 24 * 60 : minutes(row.endsAt),
  }));
}

type BookingInput = {
  patientId: string;
  clinicianMembershipId: string;
  departmentKind: DepartmentKind;
  serviceId: string;
  patientPackageId: string;
  /** Empty when no room is picked. */
  roomId: string;
  startsAtLocal: string;
  notes: string;
};

/** Where an appointment is booked and on whose behalf; `userId` is null when no staff member made it. */
export type BookingScope = {
  organizationId: string;
  activeClinic: { id: string; timezone: string };
  userId: string | null;
};

/** Makes other bookings for the same clinician or patient wait until this one has finished. */
async function holdTurn(tx: AppDatabase, id: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${id}))`);
}

/** A room in use at the active branch that fits the department, or null. */
async function bookableRoom(db: AppDatabase, actor: BookingScope, roomId: string, kind: DepartmentKind) {
  const found = await db
    .select({ id: rooms.id })
    .from(rooms)
    .where(
      and(
        eq(rooms.id, roomId),
        eq(rooms.clinicId, actor.activeClinic.id),
        eq(rooms.departmentKind, kind),
        eq(rooms.active, true),
      ),
    )
    .limit(1);
  return found[0] ?? null;
}

export async function bookAppointment(
  actor: Actor,
  input: BookingInput,
): Promise<{ id: string } | { error: ErrorCode }> {
  if (!canManageFrontDesk(actor)) return fail("forbidden");
  return createAppointment(actor, input);
}

/**
 * Books without asking who is allowed to; the caller has settled that.
 * With `oncePerPatient` a patient cannot hold two appointments at one time:
 * asking again for the very same visit answers with the one already booked.
 */
export async function createAppointment(
  actor: BookingScope,
  input: BookingInput,
  options: { oncePerPatient?: boolean } = {},
): Promise<{ id: string; already?: true } | { error: ErrorCode }> {
  const startsAt = zonedLocalToUtc(input.startsAtLocal, actor.activeClinic.timezone);
  if (!startsAt || !input.patientId || !input.clinicianMembershipId) return fail("missing");

  const db = await getDb();
  const department = await db
    .select()
    .from(departments)
    .where(
      and(
        eq(departments.clinicId, actor.activeClinic.id),
        eq(departments.kind, input.departmentKind),
      ),
    )
    .limit(1);
  if (!department[0]) return fail("wrong_department");

  const clinicians = await listClinicians(actor);
  const clinician = clinicians.find(
    (row) =>
      row.membershipId === input.clinicianMembershipId &&
      row.clinicId === actor.activeClinic.id &&
      row.treats.includes(input.departmentKind),
  );
  if (!clinician) return fail("wrong_department");

  const patient = await db
    .select()
    .from(patients)
    .where(
      and(eq(patients.id, input.patientId), eq(patients.organizationId, actor.organizationId)),
    )
    .limit(1);
  if (!patient[0]) return fail("not_found");

  let serviceId = input.serviceId;
  let patientPackageId: string | null = null;
  if (input.patientPackageId) {
    const sold = await db
      .select({
        id: patientPackages.id,
        patientId: patientPackages.patientId,
        totalSessions: patientPackages.totalSessions,
        serviceId: packages.serviceId,
        departmentKind: packages.departmentKind,
        durationMinutes: services.durationMinutes,
      })
      .from(patientPackages)
      .innerJoin(packages, eq(packages.id, patientPackages.packageId))
      .innerJoin(services, eq(services.id, packages.serviceId))
      .where(eq(patientPackages.id, input.patientPackageId))
      .limit(1);
    const pack = sold[0];
    if (!pack || pack.patientId !== input.patientId) return fail("not_found");
    if (pack.departmentKind !== input.departmentKind) return fail("wrong_department");
    const used = await arrivedCount(db, pack.id);
    if (sessionsRemaining(pack.totalSessions, used) <= 0) return fail("package_empty");
    serviceId = pack.serviceId;
    patientPackageId = pack.id;
  }

  const service = await db
    .select()
    .from(services)
    .where(
      and(
        eq(services.id, serviceId),
        eq(services.organizationId, actor.organizationId),
        eq(services.active, true),
      ),
    )
    .limit(1);
  if (!service[0] || service[0].departmentKind !== input.departmentKind) return fail("invalid");

  const endsAt = new Date(startsAt.getTime() + service[0].durationMinutes * 60_000);
  let roomId: string | null = null;
  if (input.roomId) {
    const room = await bookableRoom(db, actor, input.roomId, input.departmentKind);
    if (!room) return fail("wrong_department");
    roomId = room.id;
  }

  // The desk and the booking assistant can ask for the same time at the same moment.
  // Checking and saving happen in one turn, so only the first of them gets it.
  return withTx(db, async (tx) => {
    if (options.oncePerPatient) {
      await holdTurn(tx, input.patientId);
      const own = await tx
        .select({ id: appointments.id, startsAt: appointments.startsAt, serviceId: appointments.serviceId })
        .from(appointments)
        .where(
          and(
            eq(appointments.patientId, input.patientId),
            lt(appointments.startsAt, endsAt),
            gt(appointments.endsAt, startsAt),
            inArray(appointments.status, [...BLOCKING]),
          ),
        );
      const same = own.find((row) => row.startsAt.getTime() === startsAt.getTime() && row.serviceId === service[0].id);
      if (same) return { id: same.id, already: true as const };
      if (own.length > 0) return fail("patient_busy");
    }
    await holdTurn(tx, clinician.membershipId);
    if (await overlaps(tx, { clinicianMembershipId: clinician.membershipId }, startsAt, endsAt)) return fail("overlap");
    if (roomId && (await overlaps(tx, { roomId }, startsAt, endsAt))) return fail("room_busy");

    const id = crypto.randomUUID();
    await tx.insert(appointments).values({
      id,
      organizationId: actor.organizationId,
      clinicId: actor.activeClinic.id,
      patientId: input.patientId,
      clinicianMembershipId: clinician.membershipId,
      departmentId: department[0].id,
      serviceId: service[0].id,
      patientPackageId,
      roomId,
      startsAt,
      endsAt,
      status: "confirmed",
      notes: input.notes.trim(),
      createdBy: actor.userId,
    });
    return { id };
  });
}

export async function setAppointmentStatus(
  actor: Actor,
  appointmentId: string,
  status: AppointmentStatus,
  startsAtLocal?: string,
): Promise<{ ok: true } | { error: ErrorCode }> {
  if (!canManageFrontDesk(actor)) return fail("forbidden");
  const db = await getDb();
  const rows = await db
    .select()
    .from(appointments)
    .where(
      and(
        eq(appointments.id, appointmentId),
        eq(appointments.organizationId, actor.organizationId),
        eq(appointments.clinicId, actor.activeClinic.id),
      ),
    )
    .limit(1);
  const current = rows[0];
  if (!current) return fail("not_found");

  let startsAt = current.startsAt;
  let endsAt = current.endsAt;
  if (status === "postponed") {
    if (!startsAtLocal) return fail("date_required");
    const nextStart = zonedLocalToUtc(startsAtLocal, actor.activeClinic.timezone);
    if (!nextStart) return fail("invalid");
    const duration = current.endsAt.getTime() - current.startsAt.getTime();
    startsAt = nextStart;
    endsAt = new Date(nextStart.getTime() + duration);
  }

  if (status === "arrived" && current.patientPackageId && current.status !== "arrived") {
    const sold = await db
      .select({ total: patientPackages.totalSessions })
      .from(patientPackages)
      .where(eq(patientPackages.id, current.patientPackageId))
      .limit(1);
    const used = await arrivedCount(db, current.patientPackageId);
    if (!sold[0] || sessionsRemaining(sold[0].total, used) <= 0) return fail("package_empty");
  }

  // Taking back an arrival removes its charge, so it must not have payments on it.
  if (current.status === "arrived" && status !== "arrived") {
    const paid = await visitPaidMinor(actor.organizationId, current.patientId, current.id);
    if (paid > 0) return fail("visit_paid");
  }

  if (status !== "cancelled" && status !== "no_show") {
    if (await overlaps(db, { clinicianMembershipId: current.clinicianMembershipId }, startsAt, endsAt, current.id)) {
      return fail("overlap");
    }
    if (current.roomId && (await overlaps(db, { roomId: current.roomId }, startsAt, endsAt, current.id))) {
      return fail("room_busy");
    }
  }

  await withTx(db, async (tx) => {
    await tx
      .update(appointments)
      .set({ status, startsAt, endsAt })
      .where(eq(appointments.id, current.id));
    await syncVisitCharge(tx, actor, {
      id: current.id,
      status,
      patientId: current.patientId,
      clinicId: current.clinicId,
      serviceId: current.serviceId,
      patientPackageId: current.patientPackageId,
      priceMinor: current.priceMinor,
      startsAt,
    });
  });
  return { ok: true };
}

/** Moves an appointment to another room, or to none when `roomId` is empty. */
export async function setAppointmentRoom(
  actor: Actor,
  appointmentId: string,
  roomId: string,
): Promise<{ ok: true } | { error: ErrorCode }> {
  if (!canManageFrontDesk(actor)) return fail("forbidden");
  const db = await getDb();
  const rows = await db
    .select({
      id: appointments.id,
      status: appointments.status,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      departmentKind: departments.kind,
    })
    .from(appointments)
    .innerJoin(departments, eq(departments.id, appointments.departmentId))
    .where(
      and(
        eq(appointments.id, appointmentId),
        eq(appointments.organizationId, actor.organizationId),
        eq(appointments.clinicId, actor.activeClinic.id),
      ),
    )
    .limit(1);
  const current = rows[0];
  if (!current) return fail("not_found");
  if (!roomId) {
    await db.update(appointments).set({ roomId: null }).where(eq(appointments.id, current.id));
    return { ok: true };
  }
  const room = await bookableRoom(db, actor, roomId, current.departmentKind);
  if (!room) return fail("wrong_department");
  const live = current.status !== "cancelled" && current.status !== "no_show";
  if (live && (await overlaps(db, { roomId: room.id }, current.startsAt, current.endsAt, current.id))) {
    return fail("room_busy");
  }
  await db.update(appointments).set({ roomId: room.id }).where(eq(appointments.id, current.id));
  return { ok: true };
}

export async function listPatientVisits(actor: Actor, patientId: string) {
  const db = await getDb();
  return db
    .select({
      id: appointments.id,
      startsAt: appointments.startsAt,
      status: appointments.status,
      clinicianName: users.name,
      departmentKind: departments.kind,
      serviceName: services.name,
      /** Price agreed for this visit, and the service's list price. */
      priceMinor: appointments.priceMinor,
      listPriceMinor: services.priceMinor,
      patientPackageId: appointments.patientPackageId,
      clinicId: appointments.clinicId,
      clinicName: clinics.name,
    })
    .from(appointments)
    .innerJoin(clinics, eq(clinics.id, appointments.clinicId))
    .innerJoin(departments, eq(departments.id, appointments.departmentId))
    .innerJoin(memberships, eq(memberships.id, appointments.clinicianMembershipId))
    .innerJoin(users, eq(users.id, memberships.userId))
    .leftJoin(services, eq(services.id, appointments.serviceId))
    .where(
      and(
        eq(appointments.patientId, patientId),
        eq(appointments.organizationId, actor.organizationId),
      ),
    )
    .orderBy(asc(appointments.startsAt));
}

export async function packageUsage(actor: Actor, packageIds: string[]) {
  if (packageIds.length === 0) return new Map<string, number>();
  const db = await getDb();
  const rows = await db
    .select({ id: appointments.patientPackageId })
    .from(appointments)
    .where(
      and(
        inArray(appointments.patientPackageId, packageIds),
        eq(appointments.status, "arrived"),
        eq(appointments.organizationId, actor.organizationId),
      ),
    );
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (!row.id) continue;
    counts.set(row.id, (counts.get(row.id) ?? 0) + 1);
  }
  return counts;
}
