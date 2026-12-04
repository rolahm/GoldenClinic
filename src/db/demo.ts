import { and, eq, gte, inArray, lt } from "drizzle-orm";
import { addDays, todayInZone, zonedLocalToUtc } from "@/lib/time";
import type { AppDatabase } from "./index";
import {
  appointments,
  clinicAssignments,
  clinicalNotes,
  clinicianProfiles,
  clinics,
  departments,
  labOrderEvents,
  labOrders,
  ledgerEntries,
  memberships,
  notifications,
  organizations,
  packages,
  patientPackages,
  patients,
  rooms,
  services,
  toothCharts,
  treatmentPlanItems,
  treatmentPlans,
  users,
} from "./schema";
import { CLINIC_A, CLINIC_B, DEFAULT_ROOMS, ORG_ID } from "./seed";

type Kind = "dental" | "aesthetic";

/**
 * On a deployed site the example staff get addresses that can never receive
 * mail, so nobody can sign up as one of them.
 */
const MAIL = process.env.NODE_ENV === "production" ? "example.invalid" : "golden.clinic";

/** Example staff. The ids are fixed so the dev login keeps working across reseeds. */
const AMEER = {
  id: "33333333-3333-4333-8333-333333333331",
  membershipId: "44444444-4444-4444-8444-444444444441",
  name: "أمير",
  email: `owner@${MAIL}`,
  role: "owner" as const,
  kind: "dental" as Kind | null,
  // The owner is a dentist who also takes aesthetic appointments.
  treatsBoth: true,
  title: "د.",
  color: "teal",
  clinicIds: [] as string[],
};
const SEREEN = {
  id: "33333333-3333-4333-8333-333333333332",
  membershipId: "44444444-4444-4444-8444-444444444442",
  name: "سيرين",
  email: `desk@${MAIL}`,
  role: "secretary" as const,
  kind: null as Kind | null,
  treatsBoth: false,
  title: "",
  color: "",
  clinicIds: [CLINIC_A],
};
const NASHWA = {
  id: "33333333-3333-4333-8333-333333333333",
  membershipId: "44444444-4444-4444-8444-444444444443",
  name: "نشوى",
  email: `dentist@${MAIL}`,
  role: "clinician" as const,
  kind: "dental" as Kind | null,
  treatsBoth: false,
  title: "د.",
  color: "violet",
  clinicIds: [CLINIC_A, CLINIC_B],
};
const MOHAMMAD = {
  id: "33333333-3333-4333-8333-333333333334",
  membershipId: "44444444-4444-4444-8444-444444444444",
  name: "محمد",
  email: `laser@${MAIL}`,
  role: "clinician" as const,
  kind: "aesthetic" as Kind | null,
  treatsBoth: false,
  title: "",
  color: "rose",
  clinicIds: [CLINIC_A, CLINIC_B],
};
/** Second front desk, so each branch has its own secretary. */
const REEM = {
  id: "33333333-3333-4333-8333-333333333335",
  membershipId: "44444444-4444-4444-8444-444444444445",
  name: "ريم",
  email: `desk.haifa@${MAIL}`,
  role: "secretary" as const,
  kind: null as Kind | null,
  treatsBoth: false,
  title: "",
  color: "",
  clinicIds: [CLINIC_B],
};
// Reem goes last: her account marks the staff step as finished.
const STAFF = [AMEER, SEREEN, NASHWA, MOHAMMAD, REEM];

/** Dev-login accounts, branch names and rooms. Runs once; later edits in the app are kept. */
export async function seedDevAccounts(db: AppDatabase) {
  const done = await db.select({ id: users.id }).from(users).where(eq(users.id, REEM.id)).limit(1);
  if (done.length > 0) return;
  const org = await db.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, ORG_ID)).limit(1);
  if (!org[0]) return;

  // Branches still carrying their placeholder names get the real ones.
  const renames = [
    { id: CLINIC_A, from: "الفرع الأول", to: "عرعرة" },
    { id: CLINIC_B, from: "الفرع الثاني", to: "حيفا" },
  ];
  for (const branch of renames) {
    await db
      .update(clinics)
      .set({ name: branch.to })
      .where(and(eq(clinics.id, branch.id), eq(clinics.name, branch.from)));
  }
  await db.insert(rooms).values(DEFAULT_ROOMS).onConflictDoNothing();

  for (const person of STAFF) {
    await db
      .insert(users)
      .values({ id: person.id, name: person.name, email: person.email })
      .onConflictDoUpdate({ target: users.id, set: { name: person.name } });
    // The front desk takes payments; only the owner sees the revenue report.
    const access = {
      role: person.role,
      seesMoney: person.role !== "clinician",
      seesRevenue: person.role === "owner",
    };
    await db
      .insert(memberships)
      .values({ id: person.membershipId, userId: person.id, organizationId: ORG_ID, ...access })
      .onConflictDoUpdate({ target: memberships.id, set: access });
    await db.delete(clinicAssignments).where(eq(clinicAssignments.membershipId, person.membershipId));
    if (person.clinicIds.length > 0) {
      await db
        .insert(clinicAssignments)
        .values(person.clinicIds.map((clinicId) => ({ membershipId: person.membershipId, clinicId })));
    }
    await db.delete(clinicianProfiles).where(eq(clinicianProfiles.membershipId, person.membershipId));
    if (person.kind) {
      await db.insert(clinicianProfiles).values({
        membershipId: person.membershipId,
        departmentKind: person.kind,
        treatsBoth: person.treatsBoth,
        displayTitle: person.title,
        color: person.color,
      });
    }
  }
}

/** The lab coordinator of the dev login; she follows the lab orders of both branches. */
const LANA = {
  id: "33333333-3333-4333-8333-333333333336",
  membershipId: "44444444-4444-4444-8444-444444444446",
  name: "لانا",
  email: `lab@${MAIL}`,
};

type LabStep = (typeof labOrders.$inferSelect)["status"];

/**
 * The lab coordinator account, and on the local database a few lab orders with
 * their history. Runs once: her account marks the step as finished.
 */
export async function seedLabDemo(db: AppDatabase, local: boolean) {
  const done = await db.select({ id: users.id }).from(users).where(eq(users.id, LANA.id)).limit(1);
  if (done.length > 0) return;
  const org = await db.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, ORG_ID)).limit(1);
  if (!org[0]) return;

  const zone = "Asia/Jerusalem";
  const today = todayInZone(zone);
  const day = (offset: number) => addDays(today, offset);
  const at = (offset: number, time: string) => zonedLocalToUtc(`${day(offset)}T${time}`, zone) ?? new Date();
  // Each order: who it is for, and the days (from today) on which it moved to each status.
  const plans: {
    patient: (typeof PATIENTS)[number];
    clinicId: string;
    doctor: typeof NASHWA | typeof AMEER;
    workType: (typeof labOrders.$inferInsert)["workType"];
    labName: string;
    expected: number | null;
    notes: string;
    steps: [LabStep, number, string][];
  }[] = [
    {
      patient: PATIENTS[1],
      clinicId: CLINIC_A,
      doctor: NASHWA,
      workType: "crown",
      labName: "مختبر الجليل",
      expected: 2,
      notes: "سن 36، اللون A2",
      steps: [
        ["new", -7, ""],
        ["sent_to_lab", -6, ""],
        ["in_production", -4, ""],
      ],
    },
    {
      patient: PATIENTS[3],
      clinicId: CLINIC_A,
      doctor: NASHWA,
      workType: "bridge",
      labName: "مختبر الجليل",
      expected: 0,
      notes: "جسر 3 وحدات 24–26",
      steps: [
        ["new", -11, ""],
        ["sent_to_lab", -10, ""],
        ["in_production", -8, ""],
        ["ready_for_try_in", -1, "وصل من المختبر، بانتظار موعد التجربة"],
      ],
    },
    {
      patient: PATIENTS[5],
      clinicId: CLINIC_B,
      doctor: AMEER,
      workType: "lumineer",
      labName: "مختبر الكرمل",
      expected: -2,
      notes: "6 أسنان أمامية علوية، اللون BL2",
      steps: [
        ["new", -13, ""],
        ["sent_to_lab", -12, ""],
        ["in_production", -9, "المختبر طلب يومين إضافيين"],
      ],
    },
    {
      patient: PATIENTS[10],
      clinicId: CLINIC_B,
      doctor: NASHWA,
      workType: "denture",
      labName: "مختبر الكرمل",
      expected: -6,
      notes: "طقم علوي كامل",
      steps: [
        ["new", -24, ""],
        ["sent_to_lab", -23, ""],
        ["in_production", -20, ""],
        ["ready_for_try_in", -12, ""],
        ["in_production", -11, "تعديل بعد التجربة"],
        ["ready_for_delivery", -6, ""],
        ["delivered", -4, ""],
      ],
    },
    {
      patient: PATIENTS[8],
      clinicId: CLINIC_A,
      doctor: AMEER,
      workType: "crown",
      labName: "مختبر الجليل",
      expected: null,
      notes: "سن 14",
      steps: [["new", 0, ""]],
    },
  ];

  const known = local
    ? await db
        .select({ id: patients.id })
        .from(patients)
        .where(inArray(patients.id, plans.map((plan) => plan.patient.id)))
    : [];
  const usable = plans.filter((plan) => known.some((row) => row.id === plan.patient.id));

  await db.transaction(async (tx) => {
    await tx.insert(users).values({ id: LANA.id, name: LANA.name, email: LANA.email }).onConflictDoNothing();
    await tx
      .insert(memberships)
      .values({
        id: LANA.membershipId,
        userId: LANA.id,
        organizationId: ORG_ID,
        role: "lab_coordinator",
        seesMoney: false,
        seesRevenue: false,
      })
      .onConflictDoNothing();
    await tx
      .insert(clinicAssignments)
      .values([CLINIC_A, CLINIC_B].map((clinicId) => ({ membershipId: LANA.membershipId, clinicId })));

    const numbered = await tx
      .select({ orderNumber: labOrders.orderNumber })
      .from(labOrders)
      .where(eq(labOrders.organizationId, ORG_ID));
    let next = numbered.reduce((max, row) => Math.max(max, row.orderNumber), 0);

    for (const plan of usable) {
      const sent = plan.steps.find(([status]) => status === "sent_to_lab");
      const last = plan.steps[plan.steps.length - 1];
      const [order] = await tx
        .insert(labOrders)
        .values({
          organizationId: ORG_ID,
          orderNumber: ++next,
          patientId: plan.patient.id,
          clinicId: plan.clinicId,
          clinicianMembershipId: plan.doctor.membershipId,
          workType: plan.workType,
          labName: plan.labName,
          sentAt: sent ? day(sent[1]) : null,
          expectedAt: plan.expected === null ? null : day(plan.expected),
          status: last[0],
          notes: plan.notes,
          createdBy: plan.doctor.id,
          createdAt: at(plan.steps[0][1], "09:10"),
          updatedAt: at(last[1], "11:30"),
        })
        .returning({ id: labOrders.id });
      for (const [index, [status, offset, note]] of plan.steps.entries()) {
        // The dentist opens the order; the coordinator moves it along.
        const opened = index === 0;
        const createdAt = at(offset, opened ? "09:10" : "11:30");
        const [event] = await tx
          .insert(labOrderEvents)
          .values({
            labOrderId: order.id,
            fromStatus: opened ? null : plan.steps[index - 1][0],
            toStatus: status,
            note,
            changedBy: opened ? plan.doctor.id : LANA.id,
            createdAt,
          })
          .returning({ id: labOrderEvents.id });
        // Whoever did not make the change hears about it; only the latest one is still unread.
        await tx.insert(notifications).values({
          organizationId: ORG_ID,
          userId: opened ? LANA.id : plan.doctor.id,
          kind: "lab_order_status",
          labOrderId: order.id,
          labOrderEventId: event.id,
          readAt: index === plan.steps.length - 1 && last[0] !== "delivered" ? null : createdAt,
          createdAt,
        });
      }
    }
  });
}

/** Invented patients; the phone numbers are not real. */
const PATIENTS = [
  { name: "سارة حداد", birthDate: "1994-03-12", gender: "female" as const, notes: "" },
  { name: "يوسف منصور", birthDate: "1988-11-02", gender: "male" as const, notes: "" },
  { name: "ريم عيسى", birthDate: "2001-06-25", gender: "female" as const, notes: "" },
  { name: "أحمد زعبي", birthDate: "1979-01-17", gender: "male" as const, notes: "حساسية من البنسلين" },
  { name: "هبة ناصر", birthDate: "1996-09-08", gender: "female" as const, notes: "" },
  { name: "كريم جبارين", birthDate: "1990-04-30", gender: "male" as const, notes: "" },
  { name: "دانا شحادة", birthDate: "2003-12-19", gender: "female" as const, notes: "" },
  { name: "مريم يونس", birthDate: "1985-07-04", gender: "female" as const, notes: "بشرة حساسة" },
  { name: "عمر محاميد", birthDate: "1998-02-21", gender: "male" as const, notes: "" },
  { name: "نور إغبارية", birthDate: "1992-10-11", gender: "female" as const, notes: "" },
  { name: "تامر كبها", birthDate: "1983-05-27", gender: "male" as const, notes: "يفضّل المواعيد الصباحية" },
  { name: "ليلى سعدي", birthDate: "1999-08-15", gender: "female" as const, notes: "" },
  { name: "رامي خوري", birthDate: "1987-03-03", gender: "male" as const, notes: "" },
  { name: "جنى عثامنة", birthDate: "2005-01-29", gender: "female" as const, notes: "" },
].map((patient, index) => ({
  ...patient,
  id: `88888888-8888-4888-8888-${String(index + 1).padStart(12, "0")}`,
  phone: `05255501${String(index + 1).padStart(2, "0")}`,
}));

/** These two own a laser package. */
const HOLDERS = [PATIENTS[0], PATIENTS[4]];

/**
 * One working day. Arara fills the morning in its four rooms; the same dentist
 * and aesthetician see Haifa patients late in the afternoon.
 */
const SLOTS: { clinicId: string; who: string; time: string; kind: Kind; room: string; pack?: true }[] = [
  { clinicId: CLINIC_A, who: AMEER.membershipId, time: "09:00", kind: "dental", room: "غرفة أسنان 1" },
  { clinicId: CLINIC_A, who: AMEER.membershipId, time: "10:00", kind: "dental", room: "غرفة أسنان 1" },
  { clinicId: CLINIC_A, who: AMEER.membershipId, time: "11:30", kind: "dental", room: "غرفة أسنان 1" },
  { clinicId: CLINIC_A, who: AMEER.membershipId, time: "13:00", kind: "aesthetic", room: "غرفة تجميل 2" },
  { clinicId: CLINIC_A, who: NASHWA.membershipId, time: "09:30", kind: "dental", room: "غرفة أسنان 2" },
  { clinicId: CLINIC_A, who: NASHWA.membershipId, time: "11:00", kind: "dental", room: "غرفة أسنان 2" },
  { clinicId: CLINIC_A, who: NASHWA.membershipId, time: "12:30", kind: "dental", room: "غرفة أسنان 2" },
  { clinicId: CLINIC_A, who: MOHAMMAD.membershipId, time: "09:00", kind: "aesthetic", room: "غرفة تجميل 1" },
  { clinicId: CLINIC_A, who: MOHAMMAD.membershipId, time: "11:00", kind: "aesthetic", room: "غرفة تجميل 1" },
  { clinicId: CLINIC_A, who: MOHAMMAD.membershipId, time: "12:00", kind: "aesthetic", room: "غرفة تجميل 1", pack: true },
  { clinicId: CLINIC_A, who: MOHAMMAD.membershipId, time: "14:30", kind: "aesthetic", room: "" },
  { clinicId: CLINIC_B, who: NASHWA.membershipId, time: "16:00", kind: "dental", room: "غرفة أسنان 1" },
  { clinicId: CLINIC_B, who: NASHWA.membershipId, time: "17:15", kind: "dental", room: "غرفة أسنان 1" },
  { clinicId: CLINIC_B, who: MOHAMMAD.membershipId, time: "16:30", kind: "aesthetic", room: "غرفة تجميل 1" },
];

const FIRST_DAY = -3;
const DAYS = 10;
const METHODS = ["cash", "card", "transfer"] as const;
/** Share of each visit a patient pays on the spot, by position in the list. */
const PAYS = [1, 0.5, 0, 1];

/**
 * Example patients, a diary around today, package sales, payments and a few
 * chart entries, for trying the app on the local database. Runs once.
 */
export async function seedDemoData(db: AppDatabase) {
  const done = await db.select({ id: patients.id }).from(patients).where(eq(patients.id, PATIENTS[0].id)).limit(1);
  if (done.length > 0) return;
  const branch = await db.select({ timezone: clinics.timezone }).from(clinics).where(eq(clinics.id, CLINIC_A)).limit(1);
  if (!branch[0]) return;
  const zone = branch[0].timezone;
  const today = todayInZone(zone);
  const now = new Date();
  const at = (offset: number, time: string) => zonedLocalToUtc(`${addDays(today, offset)}T${time}`, zone);

  // Visits are spaced an hour or more apart, so only services that fit are used.
  const offered = (
    await db
      .select()
      .from(services)
      .where(and(eq(services.organizationId, ORG_ID), eq(services.active, true)))
  ).filter((service) => service.durationMinutes <= 60);
  const pack = (
    await db
      .select()
      .from(packages)
      .where(and(eq(packages.organizationId, ORG_ID), eq(packages.active, true)))
  ).find((item) => offered.some((service) => service.id === item.serviceId));
  const sections = await db
    .select()
    .from(departments)
    .where(inArray(departments.clinicId, [CLINIC_A, CLINIC_B]));
  const places = await db
    .select()
    .from(rooms)
    .where(and(inArray(rooms.clinicId, [CLINIC_A, CLINIC_B]), eq(rooms.active, true)));

  const from = at(FIRST_DAY, "00:00");
  const to = at(FIRST_DAY + DAYS, "00:00");
  if (!from || !to) return;
  // What is already in the diary, so nobody and no room gets double-booked.
  const busy = (
    await db
      .select({
        who: appointments.clinicianMembershipId,
        roomId: appointments.roomId,
        startsAt: appointments.startsAt,
        endsAt: appointments.endsAt,
        status: appointments.status,
      })
      .from(appointments)
      .where(and(eq(appointments.organizationId, ORG_ID), gte(appointments.startsAt, from), lt(appointments.startsAt, to)))
  ).filter((visit) => visit.status !== "cancelled" && visit.status !== "no_show");

  const desk = (clinicId: string) => (clinicId === CLINIC_A ? SEREEN.id : REEM.id);
  const visits: (typeof appointments.$inferInsert)[] = [];
  const ledger: (typeof ledgerEntries.$inferInsert)[] = [];
  const sold: (typeof patientPackages.$inferInsert)[] = [];
  let paid = 0;
  const pay = (
    clinicId: string,
    patientId: string,
    amountMinor: number,
    createdAt: Date,
    paidFor: { appointmentId: string } | { patientPackageId: string },
  ) => {
    if (amountMinor <= 0) return;
    ledger.push({
      organizationId: ORG_ID,
      clinicId,
      patientId,
      type: "payment",
      amountMinor,
      method: METHODS[paid++ % METHODS.length],
      source: "manual",
      ...paidFor,
      createdBy: desk(clinicId),
      createdAt,
    });
  };

  const soldAt = at(FIRST_DAY, "08:40");
  const packIds = new Map<string, string>();
  if (pack && soldAt) {
    HOLDERS.forEach((holder, index) => {
      const id = crypto.randomUUID();
      packIds.set(holder.id, id);
      sold.push({
        id,
        patientId: holder.id,
        packageId: pack.id,
        clinicId: CLINIC_A,
        totalSessions: pack.sessionCount,
        priceMinor: pack.priceMinor,
        soldAt,
        soldBy: SEREEN.id,
      });
      ledger.push({
        organizationId: ORG_ID,
        clinicId: CLINIC_A,
        patientId: holder.id,
        type: "charge",
        amountMinor: pack.priceMinor,
        source: "package",
        patientPackageId: id,
        note: pack.name,
        createdBy: SEREEN.id,
        createdAt: soldAt,
      });
      // The first holder paid in full, the second left a deposit.
      const share = index === 0 ? 1 : 0.4;
      pay(CLINIC_A, holder.id, Math.round((pack.priceMinor * share) / 100) * 100, new Date(soldAt.getTime() + 5 * 60_000), {
        patientPackageId: id,
      });
    });
  }

  const sessionsUsed = new Map<string, number>();
  for (let day = 0; day < DAYS; day++) {
    SLOTS.forEach((slot, index) => {
      // A quarter of the slots stay free, so the diary does not look machine-made.
      if ((day + index) % 4 === 3) return;
      const startsAt = at(FIRST_DAY + day, slot.time);
      const department = sections.find((item) => item.clinicId === slot.clinicId && item.kind === slot.kind);
      if (!startsAt || !department) return;

      const holder = HOLDERS[day % HOLDERS.length];
      const packId = slot.pack ? packIds.get(holder.id) : undefined;
      const patientIndex = (day * 5 + index) % PATIENTS.length;
      const patient = packId ? holder : PATIENTS[patientIndex];
      const choices = offered.filter((service) => service.departmentKind === slot.kind);
      const service = packId
        ? offered.find((item) => item.id === pack?.serviceId)
        : choices[(day + index) % Math.max(1, choices.length)];
      if (!service) return;
      const endsAt = new Date(startsAt.getTime() + service.durationMinutes * 60_000);

      const turn = day * 3 + index;
      let status: "confirmed" | "postponed" | "arrived" | "no_show" | "cancelled";
      if (endsAt <= now) {
        status = turn % 9 === 4 ? "no_show" : turn % 11 === 7 ? "cancelled" : "arrived";
      } else {
        status = turn % 10 === 6 ? "postponed" : turn % 13 === 9 ? "cancelled" : "confirmed";
      }
      if (packId && status === "arrived") {
        const used = sessionsUsed.get(packId) ?? 0;
        if (used >= (pack?.sessionCount ?? 0)) return;
        sessionsUsed.set(packId, used + 1);
      }

      const roomId = places.find((room) => room.clinicId === slot.clinicId && room.name === slot.room)?.id ?? null;
      if (status !== "cancelled" && status !== "no_show") {
        const clash = busy.some(
          (visit) =>
            visit.startsAt < endsAt &&
            visit.endsAt > startsAt &&
            (visit.who === slot.who || (roomId !== null && visit.roomId === roomId)),
        );
        if (clash) return;
        busy.push({ who: slot.who, roomId, startsAt, endsAt, status });
      }

      const id = crypto.randomUUID();
      visits.push({
        id,
        organizationId: ORG_ID,
        clinicId: slot.clinicId,
        patientId: patient.id,
        clinicianMembershipId: slot.who,
        departmentId: department.id,
        serviceId: service.id,
        patientPackageId: packId ?? null,
        roomId,
        startsAt,
        endsAt,
        status,
        createdBy: desk(slot.clinicId),
      });
      // Arriving for a single visit charges its price; package sessions are prepaid.
      if (status !== "arrived" || packId) return;
      ledger.push({
        organizationId: ORG_ID,
        clinicId: slot.clinicId,
        patientId: patient.id,
        type: "charge",
        amountMinor: service.priceMinor,
        source: "appointment",
        appointmentId: id,
        note: service.name,
        createdBy: desk(slot.clinicId),
        createdAt: startsAt,
      });
      const share = PAYS[patientIndex % PAYS.length];
      pay(slot.clinicId, patient.id, Math.round((service.priceMinor * share) / 100) * 100, new Date(endsAt.getTime() + 5 * 60_000), {
        appointmentId: id,
      });
    });
  }

  const seen = at(-2, "11:45") ?? now;
  await db.transaction(async (tx) => {
    await tx.insert(patients).values(
      PATIENTS.map((patient) => ({
        id: patient.id,
        organizationId: ORG_ID,
        fullName: patient.name,
        phone: patient.phone,
        birthDate: patient.birthDate,
        gender: patient.gender,
        notes: patient.notes,
      })),
    );
    if (sold.length > 0) await tx.insert(patientPackages).values(sold);
    if (visits.length > 0) await tx.insert(appointments).values(visits);
    if (ledger.length > 0) await tx.insert(ledgerEntries).values(ledger);
    await tx.insert(toothCharts).values(
      [
        { patientId: PATIENTS[1].id, toothFdi: 16, status: "filling" as const, note: "" },
        { patientId: PATIENTS[1].id, toothFdi: 26, status: "caries" as const, note: "تسوس عميق" },
        { patientId: PATIENTS[1].id, toothFdi: 36, status: "crown" as const, note: "" },
        { patientId: PATIENTS[1].id, toothFdi: 46, status: "missing" as const, note: "" },
        { patientId: PATIENTS[3].id, toothFdi: 11, status: "root_canal" as const, note: "" },
        { patientId: PATIENTS[3].id, toothFdi: 24, status: "filling" as const, note: "" },
        { patientId: PATIENTS[3].id, toothFdi: 37, status: "extraction_planned" as const, note: "خلع قبل الزرعة" },
      ].map((tooth) => ({ ...tooth, updatedBy: NASHWA.id, updatedAt: seen })),
    );
    await tx.insert(clinicalNotes).values([
      {
        patientId: PATIENTS[1].id,
        authorId: NASHWA.id,
        departmentKind: "dental",
        body: "ألم عند المضغ في الجهة اليسرى العلوية منذ أسبوع. تسوس عميق في السن 26، الحشوة في السن 16 سليمة. حشوة تجميلية للسن 26 ومراجعة بعد ستة أشهر.",
        createdAt: seen,
      },
      {
        patientId: PATIENTS[2].id,
        authorId: NASHWA.id,
        departmentKind: "dental",
        body: "تمت حشوة السن 26 بدون مضاعفات. السن 36 يحتاج حشوة في الزيارة القادمة.",
        source: "voice",
        createdAt: seen,
      },
    ]);

    // One file with treatment plans under way: some lines done, some still to do,
    // and one done line billed at a price agreed with the patient and half paid.
    const planned = PATIENTS[2];
    const service = (name: string) => offered.find((item) => item.name === name)?.id ?? null;
    const lines = [
      { kind: "dental", serviceId: service("فحص"), notes: "فحص أولي وصورة أشعة", done: true },
      { kind: "dental", serviceId: service("تنظيف"), notes: "إزالة الجير", done: true },
      { kind: "dental", serviceId: service("حشوة"), toothFdi: 26, notes: "تسوس عميق", done: true, billed: true },
      { kind: "dental", serviceId: service("حشوة"), toothFdi: 36, notes: "حشوة تجميلية", done: false },
      { kind: "dental", serviceId: service("تنظيف"), notes: "مراجعة بعد ستة أشهر", done: false },
    ].filter((line) => line.serviceId);
    // The treatment plan belongs to the dental record.
    for (const kind of ["dental"] as const) {
      const own = lines.filter((line) => line.kind === kind);
      if (own.length === 0) continue;
      const planId = crypto.randomUUID();
      await tx.insert(treatmentPlans).values({
        id: planId,
        patientId: planned.id,
        departmentKind: kind,
        title: kind === "dental" ? "خطة علاج أسنان" : "خطة علاج تجميل",
        status: "active",
        createdBy: kind === "dental" ? NASHWA.id : MOHAMMAD.id,
        createdAt: seen,
      });
      for (const [index, line] of own.entries()) {
        const id = crypto.randomUUID();
        await tx.insert(treatmentPlanItems).values({
          id,
          planId,
          serviceId: line.serviceId ?? null,
          packageId: null,
          toothFdi: line.toothFdi ?? null,
          notes: line.notes,
          status: line.done ? "done" : "planned",
          createdAt: new Date(seen.getTime() + index * 60_000),
        });
        const listed = offered.find((item) => item.id === line.serviceId);
        if (!line.billed || !listed) continue;
        const bill = { organizationId: ORG_ID, clinicId: CLINIC_A, patientId: planned.id, treatmentPlanItemId: id };
        await tx.insert(ledgerEntries).values([
          {
            ...bill,
            type: "charge",
            amountMinor: listed.priceMinor - 5000,
            listAmountMinor: listed.priceMinor,
            source: "plan",
            note: `${listed.name} (${line.toothFdi})`,
            createdBy: SEREEN.id,
            createdAt: seen,
          },
          {
            ...bill,
            type: "payment",
            amountMinor: 15000,
            method: "cash",
            source: "manual",
            createdBy: SEREEN.id,
            createdAt: new Date(seen.getTime() + 5 * 60_000),
          },
        ]);
      }
    }
  });
}
