import {
  boolean,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  currency: text("currency").notNull().default("ILS"),
  /** What the <img> shows: a file under /public for seeded tenants, or /api/org-logo
   * for uploads. Empty string means the owner removed it; null means never set. */
  logoUrl: text("logo_url"),
  logoStorage: text("logo_storage").$type<"blob" | "local">(),
  logoPathname: text("logo_pathname"),
  logoContentType: text("logo_content_type"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const clinics = pgTable(
  "clinics",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    address: text("address").notNull().default(""),
    phone: text("phone").notNull().default(""),
    timezone: text("timezone").notNull().default("Asia/Jerusalem"),
  },
  (table) => [
    uniqueIndex("clinics_org_name").on(table.organizationId, table.name),
  ],
);

export const departments = pgTable(
  "departments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"dental" | "aesthetic">().notNull(),
    name: text("name").notNull(),
  },
  (table) => [
    uniqueIndex("departments_clinic_kind").on(table.clinicId, table.kind),
  ],
);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  clerkUserId: text("clerk_user_id").unique(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
});

export const memberships = pgTable(
  "memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    role: text("role").$type<"owner" | "secretary" | "clinician" | "lab_coordinator">().notNull(),
    // Balances, payments and the unpaid list. Owners always have it.
    seesMoney: boolean("sees_money").notNull().default(false),
    // The revenue report. Owners always have it.
    seesRevenue: boolean("sees_revenue").notNull().default(false),
  },
  (table) => [
    uniqueIndex("memberships_user_org").on(table.userId, table.organizationId),
  ],
);

export const clinicAssignments = pgTable(
  "clinic_assignments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    membershipId: uuid("membership_id")
      .notNull()
      .references(() => memberships.id, { onDelete: "cascade" }),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
  },
  (table) => [
    uniqueIndex("clinic_assignments_unique").on(
      table.membershipId,
      table.clinicId,
    ),
  ],
);

export const clinicianProfiles = pgTable("clinician_profiles", {
  membershipId: uuid("membership_id")
    .primaryKey()
    .references(() => memberships.id, { onDelete: "cascade" }),
  // Main department: dental makes a dentist, aesthetic an aesthetician.
  departmentKind: text("department_kind")
    .$type<"dental" | "aesthetic">()
    .notNull(),
  // Also bookable in the other department, e.g. a dentist doing aesthetics.
  treatsBoth: boolean("treats_both").notNull().default(false),
  displayTitle: text("display_title").notNull().default(""),
  // Key of a palette color in `lib/colors`; their appointments show in it.
  color: text("color").notNull().default(""),
});

export const rooms = pgTable(
  "rooms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    departmentKind: text("department_kind")
      .$type<"dental" | "aesthetic">()
      .notNull(),
    active: boolean("active").notNull().default(true),
  },
  (table) => [uniqueIndex("rooms_clinic_name").on(table.clinicId, table.name)],
);

export const patients = pgTable(
  "patients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    fullName: text("full_name").notNull(),
    phone: text("phone").notNull(),
    nationalId: text("national_id").notNull().default(""),
    birthDate: text("birth_date"),
    gender: text("gender").$type<"female" | "male" | "unspecified">(),
    notes: text("notes").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("patients_org_phone").on(table.organizationId, table.phone),
  ],
);

export const patientPhotos = pgTable("patient_photos", {
  id: uuid("id").primaryKey().defaultRandom(),
  patientId: uuid("patient_id")
    .notNull()
    .references(() => patients.id, { onDelete: "cascade" }),
  storage: text("storage").$type<"blob" | "local">().notNull(),
  pathname: text("pathname").notNull(),
  contentType: text("content_type").notNull(),
  kind: text("kind")
    .$type<"id_document" | "clinical" | "treatment_plan" | "other">()
    .notNull(),
  caption: text("caption").notNull().default(""),
  uploadedBy: uuid("uploaded_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const services = pgTable("services", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  departmentKind: text("department_kind")
    .$type<"dental" | "aesthetic">()
    .notNull(),
  name: text("name").notNull(),
  durationMinutes: integer("duration_minutes").notNull(),
  priceMinor: integer("price_minor").notNull(),
  active: boolean("active").notNull().default(true),
});

export const packages = pgTable("packages", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  serviceId: uuid("service_id")
    .notNull()
    .references(() => services.id),
  departmentKind: text("department_kind")
    .$type<"dental" | "aesthetic">()
    .notNull(),
  name: text("name").notNull(),
  sessionCount: integer("session_count").notNull(),
  priceMinor: integer("price_minor").notNull(),
  active: boolean("active").notNull().default(true),
});

export const patientPackages = pgTable("patient_packages", {
  id: uuid("id").primaryKey().defaultRandom(),
  patientId: uuid("patient_id")
    .notNull()
    .references(() => patients.id, { onDelete: "cascade" }),
  packageId: uuid("package_id")
    .notNull()
    .references(() => packages.id),
  clinicId: uuid("clinic_id")
    .notNull()
    .references(() => clinics.id),
  totalSessions: integer("total_sessions").notNull(),
  priceMinor: integer("price_minor").notNull(),
  soldAt: timestamp("sold_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  soldBy: uuid("sold_by").references(() => users.id),
});

export const appointments = pgTable(
  "appointments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    clinicianMembershipId: uuid("clinician_membership_id")
      .notNull()
      .references(() => memberships.id),
    departmentId: uuid("department_id")
      .notNull()
      .references(() => departments.id),
    serviceId: uuid("service_id").references(() => services.id),
    patientPackageId: uuid("patient_package_id").references(
      () => patientPackages.id,
    ),
    roomId: uuid("room_id").references(() => rooms.id),
    /** Price agreed with this patient for this visit; null while it is the service's list price. */
    priceMinor: integer("price_minor"),
    startsAt: timestamp("starts_at", { withTimezone: true, mode: "date" }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true, mode: "date" }).notNull(),
    status: text("status")
      .$type<"confirmed" | "postponed" | "arrived" | "no_show" | "cancelled">()
      .notNull(),
    notes: text("notes").notNull().default(""),
    createdBy: uuid("created_by").references(() => users.id),
  },
  (table) => [
    index("appointments_clinic_start").on(table.clinicId, table.startsAt),
    index("appointments_clinician_start").on(
      table.clinicianMembershipId,
      table.startsAt,
    ),
    index("appointments_package").on(table.patientPackageId),
    index("appointments_room_start").on(table.roomId, table.startsAt),
  ],
);

/** Every WhatsApp template sent (or tried) for an appointment, so nothing sends twice. */
export const waMessages = pgTable(
  "wa_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    appointmentId: uuid("appointment_id")
      .notNull()
      .references(() => appointments.id, { onDelete: "cascade" }),
    template: text("template").$type<"appointment_set" | "appointment_reminder">().notNull(),
    /** The appointment time the message spoke of; a moved appointment messages again. */
    startsAt: timestamp("starts_at", { withTimezone: true, mode: "date" }).notNull(),
    toPhone: text("to_phone").notNull(),
    status: text("status").$type<"sent" | "failed">().notNull(),
    error: text("error").notNull().default(""),
    waMessageId: text("wa_message_id").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("wa_messages_appointment").on(table.appointmentId, table.template),
    index("wa_messages_org_created").on(table.organizationId, table.createdAt),
  ],
);

export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    type: text("type").$type<"charge" | "payment">().notNull(),
    amountMinor: integer("amount_minor").notNull(),
    /** What a charge was before its price was changed for this patient; null while it is the list price. */
    listAmountMinor: integer("list_amount_minor"),
    method: text("method").$type<"cash" | "card" | "transfer">(),
    source: text("source")
      .$type<"appointment" | "package" | "manual" | "plan">()
      .notNull(),
    appointmentId: uuid("appointment_id").references(() => appointments.id, {
      onDelete: "cascade",
    }),
    patientPackageId: uuid("patient_package_id").references(
      () => patientPackages.id,
    ),
    /** The treatment-plan line this charge bills, or this payment was taken for. */
    treatmentPlanItemId: uuid("treatment_plan_item_id").references(
      () => treatmentPlanItems.id,
      { onDelete: "set null" },
    ),
    note: text("note").notNull().default(""),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("ledger_patient").on(table.patientId),
    index("ledger_appointment").on(table.appointmentId),
    index("ledger_plan_item").on(table.treatmentPlanItemId),
  ],
);

export const toothCharts = pgTable(
  "tooth_charts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    toothFdi: integer("tooth_fdi").notNull(),
    status: text("status")
      .$type<
        | "sound"
        | "caries"
        | "filling"
        | "crown"
        | "missing"
        | "implant"
        | "root_canal"
        | "extraction_planned"
      >()
      .notNull(),
    note: text("note").notNull().default(""),
    updatedBy: uuid("updated_by").references(() => users.id),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("tooth_charts_patient_tooth").on(table.patientId, table.toothFdi),
  ],
);

export const clinicalNotes = pgTable("clinical_notes", {
  id: uuid("id").primaryKey().defaultRandom(),
  patientId: uuid("patient_id")
    .notNull()
    .references(() => patients.id, { onDelete: "cascade" }),
  appointmentId: uuid("appointment_id").references(() => appointments.id),
  authorId: uuid("author_id")
    .notNull()
    .references(() => users.id),
  departmentKind: text("department_kind")
    .$type<"dental" | "aesthetic">()
    .notNull(),
  /** The note itself, typed or dictated. */
  body: text("body").notNull().default(""),
  source: text("source")
    .$type<"manual" | "voice" | "whatsapp" | "scan">()
    .notNull()
    .default("manual"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const treatmentPlans = pgTable("treatment_plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  patientId: uuid("patient_id")
    .notNull()
    .references(() => patients.id, { onDelete: "cascade" }),
  departmentKind: text("department_kind")
    .$type<"dental" | "aesthetic">()
    .notNull(),
  title: text("title").notNull(),
  status: text("status")
    .$type<"draft" | "active" | "completed">()
    .notNull()
    .default("active"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const treatmentPlanItems = pgTable("treatment_plan_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  planId: uuid("plan_id")
    .notNull()
    .references(() => treatmentPlans.id, { onDelete: "cascade" }),
  serviceId: uuid("service_id").references(() => services.id),
  packageId: uuid("package_id").references(() => packages.id),
  toothFdi: integer("tooth_fdi"),
  notes: text("notes").notNull().default(""),
  status: text("status").$type<"planned" | "done">().notNull().default("planned"),
  /** Lines are shown in the order they were added. */
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

// ── Dental lab orders ───────────────────────────────────────────────────────

/** Work sent to an outside dental lab for one patient: a crown, a bridge and so on. */
export const labOrders = pgTable(
  "lab_orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** Running number inside the organization, shown as LAB-00012. */
    orderNumber: integer("order_number").notNull(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id),
    /** The dentist the work is for. A dentist sees only the orders of their own patients. */
    clinicianMembershipId: uuid("clinician_membership_id")
      .notNull()
      .references(() => memberships.id),
    workType: text("work_type").$type<"crown" | "lumineer" | "denture" | "bridge">().notNull(),
    labName: text("lab_name").notNull(),
    /** Day the work went out to the lab, and the day it is expected back (`YYYY-MM-DD`). */
    sentAt: date("sent_at", { mode: "string" }),
    expectedAt: date("expected_at", { mode: "string" }),
    /** Where the order stands now. Every change is also kept in `lab_order_events`. */
    status: text("status")
      .$type<
        | "new"
        | "sent_to_lab"
        | "in_production"
        | "ready_for_try_in"
        | "ready_for_delivery"
        | "delivered"
        | "cancelled"
      >()
      .notNull()
      .default("new"),
    notes: text("notes").notNull().default(""),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("lab_orders_org_number").on(table.organizationId, table.orderNumber),
    index("lab_orders_patient").on(table.patientId),
    index("lab_orders_clinician").on(table.clinicianMembershipId),
    index("lab_orders_org_status").on(table.organizationId, table.status),
  ],
);

/**
 * The history of a lab order: one row per status it was given, with who and
 * when. Rows are only ever added, never changed or removed.
 */
export const labOrderEvents = pgTable(
  "lab_order_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    labOrderId: uuid("lab_order_id")
      .notNull()
      .references(() => labOrders.id, { onDelete: "cascade" }),
    /** Status before the change; null on the row that records the order being created. */
    fromStatus: text("from_status"),
    toStatus: text("to_status").notNull(),
    note: text("note").notNull().default(""),
    changedBy: uuid("changed_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("lab_order_events_order").on(table.labOrderId, table.createdAt)],
);

/** Messages for one member of staff inside the system, such as a lab order changing status. */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** Who it is for. */
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"lab_order_status">().notNull(),
    labOrderId: uuid("lab_order_id").references(() => labOrders.id, { onDelete: "cascade" }),
    labOrderEventId: uuid("lab_order_event_id").references(() => labOrderEvents.id, {
      onDelete: "cascade",
    }),
    /** Null until the person has seen it. */
    readAt: timestamp("read_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("notifications_user").on(table.userId, table.readAt)],
);

/**
 * Money the clinic spent, such as materials it bought. A plain log next to
 * the revenue; nothing is calculated from it.
 */
export const expenses = pgTable(
  "expenses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id),
    /** The day it was paid, in the branch's own calendar. */
    spentOn: date("spent_on", { mode: "string" }).notNull(),
    category: text("category")
      .$type<"materials" | "equipment" | "lab" | "maintenance" | "other">()
      .notNull()
      .default("materials"),
    /** What was bought. */
    description: text("description").notNull().default(""),
    supplier: text("supplier").notNull().default(""),
    amountMinor: integer("amount_minor").notNull(),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("expenses_org_day").on(table.organizationId, table.spentOn)],
);
