import { and, eq, isNull } from "drizzle-orm";
import type { AppDatabase } from "./index";
import { clinics, departments, organizations, packages, rooms, services } from "./schema";

export const ORG_ID = "11111111-1111-4111-8111-111111111111";
export const CLINIC_A = "22222222-2222-4222-8222-222222222221";
export const CLINIC_B = "22222222-2222-4222-8222-222222222222";

const SERVICE_CHECKUP = "66666666-6666-4666-8666-666666666661";
const SERVICE_FILLING = "66666666-6666-4666-8666-666666666662";
const SERVICE_CLEANING = "66666666-6666-4666-8666-666666666663";
const SERVICE_FACE = "66666666-6666-4666-8666-666666666664";
const SERVICE_LASER = "66666666-6666-4666-8666-666666666665";
const PACKAGE_LASER = "77777777-7777-4777-8777-777777777771";

/** Arara has two dental and two aesthetic rooms; owners edit rooms on the Staff page. */
export const DEFAULT_ROOMS = [
  { clinicId: CLINIC_A, name: "غرفة أسنان 1", departmentKind: "dental" as const },
  { clinicId: CLINIC_A, name: "غرفة أسنان 2", departmentKind: "dental" as const },
  { clinicId: CLINIC_A, name: "غرفة تجميل 1", departmentKind: "aesthetic" as const },
  { clinicId: CLINIC_A, name: "غرفة تجميل 2", departmentKind: "aesthetic" as const },
  { clinicId: CLINIC_B, name: "غرفة أسنان 1", departmentKind: "dental" as const },
  { clinicId: CLINIC_B, name: "غرفة تجميل 1", departmentKind: "aesthetic" as const },
];

export async function seed(db: AppDatabase) {
  const existing = await db
    .select({ id: organizations.id })
    .from(organizations)
    .where(eq(organizations.slug, "golden"))
    .limit(1);
  if (existing.length > 0) {
    // Databases seeded before logos existed: set it once; an owner's removal ("") stays.
    await db
      .update(organizations)
      .set({ logoUrl: "/logos/golden.png" })
      .where(and(eq(organizations.slug, "golden"), isNull(organizations.logoUrl)));
    return;
  }

  await db.insert(organizations).values({
    id: ORG_ID,
    slug: "golden",
    name: "Golden Clinic",
    currency: "ILS",
    logoUrl: "/logos/golden.png",
  });

  await db.insert(clinics).values([
    {
      id: CLINIC_A,
      organizationId: ORG_ID,
      name: "عرعرة",
      address: "",
      phone: "",
      timezone: "Asia/Jerusalem",
    },
    {
      id: CLINIC_B,
      organizationId: ORG_ID,
      name: "حيفا",
      address: "",
      phone: "",
      timezone: "Asia/Jerusalem",
    },
  ]);

  await db.insert(departments).values([
    { id: "55555555-5555-4555-8555-555555555551", clinicId: CLINIC_A, kind: "dental", name: "أسنان" },
    { id: "55555555-5555-4555-8555-555555555552", clinicId: CLINIC_A, kind: "aesthetic", name: "تجميل" },
    { id: "55555555-5555-4555-8555-555555555553", clinicId: CLINIC_B, kind: "dental", name: "أسنان" },
    { id: "55555555-5555-4555-8555-555555555554", clinicId: CLINIC_B, kind: "aesthetic", name: "تجميل" },
  ]);

  await db.insert(rooms).values(DEFAULT_ROOMS);

  await db.insert(services).values([
    { id: SERVICE_CHECKUP, organizationId: ORG_ID, departmentKind: "dental", name: "فحص", durationMinutes: 30, priceMinor: 20000, active: true },
    { id: SERVICE_FILLING, organizationId: ORG_ID, departmentKind: "dental", name: "حشوة", durationMinutes: 45, priceMinor: 35000, active: true },
    { id: SERVICE_CLEANING, organizationId: ORG_ID, departmentKind: "dental", name: "تنظيف", durationMinutes: 30, priceMinor: 25000, active: true },
    { id: SERVICE_FACE, organizationId: ORG_ID, departmentKind: "aesthetic", name: "علاج وجه", durationMinutes: 60, priceMinor: 40000, active: true },
    { id: SERVICE_LASER, organizationId: ORG_ID, departmentKind: "aesthetic", name: "جلسة ليزر", durationMinutes: 30, priceMinor: 15000, active: true },
  ]);

  await db.insert(packages).values({
    id: PACKAGE_LASER,
    organizationId: ORG_ID,
    serviceId: SERVICE_LASER,
    departmentKind: "aesthetic",
    name: "إزالة شعر بالليزر",
    sessionCount: 10,
    priceMinor: 100000,
    active: true,
  });
}
