import "server-only";

import { timingSafeEqual } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { appointments, clinics, departments, memberships, organizations, patients, services, users } from "@/db/schema";
import { freeSlots, isClosedDate, SLOT_STEP } from "@/lib/calendar";
import { phoneKey } from "@/lib/phone";
import { addDays, formatTime, isDay, todayInZone } from "@/lib/time";
import { createAppointment, listBusy, listClinicians } from "@/server/appointments";
import { notifyAppointment } from "@/server/whatsapp";

/**
 * What the booking assistant (the WhatsApp flow in n8n) may do: see what can
 * be booked, see free times, and book for the phone number it is talking to.
 * It never sees prices, other patients or anything clinical.
 */

export type BookingApiError =
  | "invalid"
  | "not_found"
  | "past"
  | "too_far"
  | "no_time"
  | "name_required"
  | "patient_busy";

/** How long before an appointment it can still be booked, and how far ahead. */
const LEAD_MINUTES = 60;
const MAX_DAYS_AHEAD = 90;
const MAX_DAYS_PER_QUESTION = 7;
/** Shown to staff on the appointment, so they know where it came from. */
const BOOKED_NOTE = "حجز عبر واتساب";

/**
 * Null when the request carries the key shared with the assistant, otherwise
 * the answer to send back. Without a key set, the addresses do not exist.
 */
export function refuseWithoutKey(request: Request) {
  const key = process.env.BOOKING_API_KEY ?? "";
  if (!key) return Response.json({ error: "not_found" }, { status: 404 });
  const sent = Buffer.from((request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""));
  const expected = Buffer.from(key);
  if (sent.length !== expected.length || !timingSafeEqual(sent, expected)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  return null;
}

export function bookingAnswer(result: object, created = false) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!("error" in result)) return Response.json(result, { status: created ? 201 : 200, headers });
  const status = result.error === "not_found" ? 404 : result.error === "no_time" || result.error === "patient_busy" ? 409 : 400;
  return Response.json(result, { status, headers });
}

function fail(error: BookingApiError) {
  return { error };
}

async function clinicOrganization() {
  const db = await getDb();
  const found = await db.select().from(organizations).where(eq(organizations.slug, "golden")).limit(1);
  return found[0] ?? null;
}

function weekday(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en", { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, day)));
}

/** Branches, and the treatments that can be booked in each of them. */
export async function bookingOptions() {
  const organization = await clinicOrganization();
  if (!organization) return fail("not_found");
  const db = await getDb();
  const [branches, offered, clinicians, sections] = await Promise.all([
    db
      .select({ id: clinics.id, name: clinics.name, address: clinics.address })
      .from(clinics)
      .where(eq(clinics.organizationId, organization.id))
      .orderBy(asc(clinics.name)),
    db
      .select({ id: services.id, name: services.name, department: services.departmentKind, minutes: services.durationMinutes })
      .from(services)
      .where(and(eq(services.organizationId, organization.id), eq(services.active, true)))
      .orderBy(asc(services.departmentKind), asc(services.name)),
    listClinicians({ organizationId: organization.id }),
    db
      .select({ clinicId: departments.clinicId, kind: departments.kind })
      .from(departments)
      .innerJoin(clinics, eq(clinics.id, departments.clinicId))
      .where(eq(clinics.organizationId, organization.id)),
  ]);
  // A treatment is bookable in a branch that has its department and someone there who treats in it.
  const bookableIn = (department: "dental" | "aesthetic") =>
    branches
      .filter(
        (branch) =>
          sections.some((row) => row.clinicId === branch.id && row.kind === department) &&
          clinicians.some((person) => person.clinicId === branch.id && person.treats.includes(department)),
      )
      .map((branch) => branch.id);
  return {
    clinic: organization.name,
    branches,
    services: offered
      .map((service) => ({ ...service, branchIds: bookableIn(service.department) }))
      .filter((service) => service.branchIds.length > 0),
  };
}

/** Whether this phone number already has a patient file, and under which name. */
export async function patientByPhone(phone: string) {
  const key = phoneKey(phone);
  if (!key) return fail("invalid");
  const organization = await clinicOrganization();
  if (!organization) return fail("not_found");
  const patient = await findPatient(organization.id, key);
  return patient ? { known: true as const, name: patient.fullName } : { known: false as const };
}

async function findPatient(organizationId: string, key: string) {
  const db = await getDb();
  const everyone = await db
    .select({ id: patients.id, fullName: patients.fullName, phone: patients.phone })
    .from(patients)
    .where(eq(patients.organizationId, organizationId));
  return everyone.find((row) => phoneKey(row.phone) === key) ?? null;
}

/** The branch, the treatment and the people who give it there. */
async function bookable(branchId: string, serviceId: string) {
  const organization = await clinicOrganization();
  if (!organization || !isUuid(branchId) || !isUuid(serviceId)) return null;
  const db = await getDb();
  const [branch, service, clinicians] = await Promise.all([
    db
      .select({ id: clinics.id, name: clinics.name, timezone: clinics.timezone })
      .from(clinics)
      .where(and(eq(clinics.id, branchId), eq(clinics.organizationId, organization.id)))
      .limit(1),
    db
      .select()
      .from(services)
      .where(and(eq(services.id, serviceId), eq(services.organizationId, organization.id), eq(services.active, true)))
      .limit(1),
    listClinicians({ organizationId: organization.id }),
  ]);
  if (!branch[0] || !service[0]) return null;
  const staff = clinicians.filter(
    (person) => person.clinicId === branch[0].id && person.treats.includes(service[0].departmentKind),
  );
  return { organization, branch: branch[0], service: service[0], staff };
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

/** Free start times on one day, per clinician, least busy first. */
async function freeByClinician(found: NonNullable<Awaited<ReturnType<typeof bookable>>>, date: string) {
  if (isClosedDate(date)) return [];
  const zone = found.branch.timezone;
  const busy = await listBusy({ organizationId: found.organization.id, activeClinic: { timezone: zone } }, date);
  if (!busy) return [];
  const soonest = new Date(Date.now() + LEAD_MINUTES * 60_000);
  const day = todayInZone(zone, soonest);
  const clock = formatTime(soonest, zone);
  const notBefore = date < day ? 24 * 60 : date === day ? Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5)) : 0;
  const load = (membershipId: string) => busy.filter((span) => span.clinicianMembershipId === membershipId).length;
  return found.staff
    .map((person) => ({
      person,
      times: freeSlots(busy, { clinicianMembershipId: person.membershipId, roomId: "" }, found.service.durationMinutes, notBefore),
    }))
    .sort((a, b) => load(a.person.membershipId) - load(b.person.membershipId));
}

function dayProblem(date: string, zone: string): BookingApiError | null {
  if (!isDay(date)) return "invalid";
  const today = todayInZone(zone);
  if (date < today) return "past";
  if (date > addDays(today, MAX_DAYS_AHEAD)) return "too_far";
  return null;
}

const NOON = 12 * 60;

function minutesOf(time: string) {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

/**
 * Sorted start times folded into stretches: `{ from: "08:00", to: "09:30" }`
 * means every start time from 08:00 to 09:30 is free.
 */
function stretches(times: string[]) {
  const found: { from: string; to: string }[] = [];
  for (const time of times) {
    const last = found[found.length - 1];
    if (last && minutesOf(time) - minutesOf(last.to) === SLOT_STEP) last.to = time;
    else found.push({ from: time, to: time });
  }
  return found;
}

/**
 * When the treatment can start in the branch, for `days` days from `date`.
 * A patient is asked "morning or evening?", so each day comes split at noon.
 */
export async function availability(input: { branchId: string; serviceId: string; date: string; days: number }) {
  const found = await bookable(input.branchId, input.serviceId);
  if (!found) return fail("not_found");
  const problem = dayProblem(input.date, found.branch.timezone);
  if (problem) return fail(problem);
  const count = Math.min(Math.max(Math.trunc(input.days) || 1, 1), MAX_DAYS_PER_QUESTION);
  const days = [];
  for (let offset = 0; offset < count; offset++) {
    const date = addDays(input.date, offset);
    if (dayProblem(date, found.branch.timezone)) break;
    const perPerson = await freeByClinician(found, date);
    const times = [...new Set(perPerson.flatMap((row) => row.times))].sort();
    days.push({
      date,
      weekday: weekday(date),
      closed: isClosedDate(date),
      morning: stretches(times.filter((time) => minutesOf(time) < NOON)),
      evening: stretches(times.filter((time) => minutesOf(time) >= NOON)),
    });
  }
  return {
    branch: found.branch.name,
    service: found.service.name,
    minutes: found.service.durationMinutes,
    everyMinutes: SLOT_STEP,
    days,
  };
}

/**
 * Books the treatment for the patient with this phone number, with whoever is
 * free at that time. A number without a patient file gets one, under `name`.
 */
export async function bookForPhone(input: {
  branchId: string;
  serviceId: string;
  date: string;
  time: string;
  phone: string;
  name: string;
}) {
  const key = phoneKey(input.phone);
  if (!key || !/^\d{2}:\d{2}$/.test(input.time)) return fail("invalid");
  const found = await bookable(input.branchId, input.serviceId);
  if (!found) return fail("not_found");
  const problem = dayProblem(input.date, found.branch.timezone);
  if (problem) return fail(problem);

  const perPerson = await freeByClinician(found, input.date);
  const candidates = perPerson.filter((row) => row.times.includes(input.time));
  const otherTimes = () => ({
    error: "no_time" as const,
    times: [...new Set(perPerson.flatMap((row) => row.times))].sort(),
  });
  if (candidates.length === 0) return otherTimes();

  const db = await getDb();
  let patient = await findPatient(found.organization.id, key);
  if (!patient) {
    const fullName = input.name.trim();
    if (!fullName) return fail("name_required");
    try {
      const id = crypto.randomUUID();
      await db.insert(patients).values({ id, organizationId: found.organization.id, fullName, phone: key });
      patient = { id, fullName, phone: key };
    } catch (error) {
      // The same number was added a moment ago by another message.
      patient = await findPatient(found.organization.id, key);
      if (!patient) throw error;
    }
  }

  for (const { person } of candidates) {
    const result = await createAppointment(
      { organizationId: found.organization.id, activeClinic: found.branch, userId: null },
      {
        patientId: patient.id,
        clinicianMembershipId: person.membershipId,
        departmentKind: found.service.departmentKind,
        serviceId: found.service.id,
        patientPackageId: "",
        roomId: "",
        startsAtLocal: `${input.date}T${input.time}`,
        notes: BOOKED_NOTE,
      },
      { oncePerPatient: true },
    );
    if ("error" in result) {
      // Someone took this clinician's time a moment ago; another one may still be free.
      if (result.error === "overlap") continue;
      return fail(result.error === "patient_busy" ? "patient_busy" : "invalid");
    }
    if (!result.already) await notifyAppointment(result.id, "appointment_set");
    return confirmation(result.id, Boolean(result.already));
  }
  return otherTimes();
}

async function confirmation(appointmentId: string, already: boolean) {
  const db = await getDb();
  const rows = await db
    .select({
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      timezone: clinics.timezone,
      branch: clinics.name,
      address: clinics.address,
      service: services.name,
      clinician: users.name,
      patient: patients.fullName,
    })
    .from(appointments)
    .innerJoin(clinics, eq(clinics.id, appointments.clinicId))
    .innerJoin(patients, eq(patients.id, appointments.patientId))
    .innerJoin(memberships, eq(memberships.id, appointments.clinicianMembershipId))
    .innerJoin(users, eq(users.id, memberships.userId))
    .leftJoin(services, eq(services.id, appointments.serviceId))
    .where(eq(appointments.id, appointmentId))
    .limit(1);
  const row = rows[0];
  if (!row) return fail("not_found");
  const date = todayInZone(row.timezone, row.startsAt);
  return {
    booked: true as const,
    /** True when this very appointment had been booked before and nothing new was made. */
    already,
    appointmentId,
    date,
    weekday: weekday(date),
    time: formatTime(row.startsAt, row.timezone),
    until: formatTime(row.endsAt, row.timezone),
    branch: row.branch,
    address: row.address,
    service: row.service ?? "",
    with: row.clinician,
    patient: row.patient,
  };
}
