"use server";

import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { clearDevUser, getActor, setActiveClinic, setDevUser } from "@/lib/auth";
import { calendarHref, isCalendarView } from "@/lib/calendar";
import { majorToMinor } from "@/lib/money";
import { inspectImage, storeImage } from "@/lib/photos";
import type { DepartmentKind } from "@/lib/permissions";
import { TOOTH_STATUSES, type ToothStatus } from "@/lib/teeth";
import type { ActionState, ErrorCode } from "@/server/action-state";
import {
  bookAppointment,
  setAppointmentRoom,
  setAppointmentStatus,
  type AppointmentStatus,
} from "@/server/appointments";
import { deletePackage, deleteService, savePackage, saveService } from "@/server/catalog";
import { addNote, addPlanItem, saveTeeth, setPlanItemStatus } from "@/server/clinical";
import {
  billPlanItem,
  deletePatientPackage,
  recordPayment,
  sellPackage,
  setChargePrice,
  setVisitPrice,
  unbillPlanItem,
  updatePatientPackage,
} from "@/server/ledger";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { organizations, patientPhotos } from "@/db/schema";
import { accessPatient, savePatient, type PatientInput } from "@/server/patients";
import { addRoom, removeRoom } from "@/server/rooms";
import { addStaff, renameClinic, updateStaff, type StaffInput } from "@/server/staff";
import { notifyAppointment } from "@/server/whatsapp";
import { canManageFrontDesk } from "@/lib/permissions";

async function settle(path: string, error?: ErrorCode): Promise<ActionState> {
  const locale = await getLocale();
  revalidatePath("/", "layout");
  const href = error
    ? `${path}${path.includes("?") ? "&" : "?"}error=${error}`
    : path;
  redirect({ href, locale });
  return null;
}

const PATIENT_TABS = ["clinical", "photos", "finance"];

/** Patient file URL that keeps the tab the form was submitted from. */
function patientPath(patientId: string, formData: FormData) {
  const tab = String(formData.get("tab") || "");
  return PATIENT_TABS.includes(tab) ? `/patients/${patientId}?tab=${tab}` : `/patients/${patientId}`;
}

function patientInput(formData: FormData): PatientInput {
  const gender = String(formData.get("gender") || "");
  return {
    fullName: String(formData.get("fullName") || ""),
    phone: String(formData.get("phone") || ""),
    nationalId: String(formData.get("nationalId") || ""),
    birthDate: String(formData.get("birthDate") || ""),
    gender: gender === "female" || gender === "male" || gender === "unspecified" ? gender : "",
    notes: String(formData.get("notes") || ""),
  };
}

export async function devSignIn(formData: FormData) {
  const ok = await setDevUser(String(formData.get("userId") || ""));
  if (!ok) await settle("/sign-in", "forbidden");
  // The calendar sends a lab coordinator on to the lab orders.
  await settle("/calendar");
}

export async function devSignOut() {
  await clearDevUser();
  await settle("/sign-in");
}

export async function switchClinic(formData: FormData) {
  await setActiveClinic(String(formData.get("clinicId") || ""));
  await settle("/calendar");
}

export async function savePatientAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const id = String(formData.get("patientId") || "");
  const result = await savePatient(actor, patientInput(formData), id || undefined);
  if ("error" in result) return result;
  await settle(`/patients/${result.id}`);
  return null;
}

export async function bookAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const kind = String(formData.get("departmentKind") || "");
  if (kind !== "dental" && kind !== "aesthetic") return { error: "wrong_department" };
  const result = await bookAppointment(actor, {
    patientId: String(formData.get("patientId") || ""),
    clinicianMembershipId: String(formData.get("clinicianMembershipId") || ""),
    departmentKind: kind,
    serviceId: String(formData.get("serviceId") || ""),
    patientPackageId: String(formData.get("patientPackageId") || ""),
    roomId: String(formData.get("roomId") || ""),
    startsAtLocal: String(formData.get("startsAt") || ""),
    notes: String(formData.get("notes") || ""),
  });
  if ("error" in result) return result;
  await notifyAppointment(result.id, "appointment_set");
  // Booked from inside the patient's file: stay there. Otherwise show the day that was booked.
  if (formData.get("returnTo") === "patient") {
    await settle(`/patients/${String(formData.get("patientId") || "")}`);
    return null;
  }
  const date = String(formData.get("startsAt") || "").slice(0, 10);
  const view = String(formData.get("view") || "");
  await settle(calendarHref(isCalendarView(view) ? view : "day", date));
  return null;
}

export async function statusAction(formData: FormData) {
  const actor = await getActor();
  const status = String(formData.get("status") || "") as AppointmentStatus;
  const allowed: AppointmentStatus[] = ["confirmed", "postponed", "arrived", "no_show", "cancelled"];
  const back = String(formData.get("returnTo") || "/calendar");
  if (!allowed.includes(status)) {
    await settle(back, "invalid");
    return;
  }
  const result = await setAppointmentStatus(
    actor,
    String(formData.get("appointmentId") || ""),
    status,
    String(formData.get("startsAt") || "") || undefined,
  );
  if ("error" in result) await settle(back, result.error);
  await settle(back);
}

/** One visit changed from inside the patient file: its price for this patient, its status, or both. */
export async function visitAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const patientId = String(formData.get("patientId") || "");
  const appointmentId = String(formData.get("appointmentId") || "");
  // The price goes first, so a patient marked as arrived is billed the new price.
  const typed = formData.get("amount");
  if (typed !== null) {
    const amount = majorToMinor(String(typed));
    if (amount === null) return { error: "invalid" };
    const priced = await setVisitPrice(actor, { patientId, appointmentId, amountMinor: amount });
    if ("error" in priced) return priced;
  }
  const status = formData.get("status");
  if (status !== null) {
    const allowed: AppointmentStatus[] = ["confirmed", "postponed", "arrived", "no_show", "cancelled"];
    if (!allowed.includes(status as AppointmentStatus)) return { error: "invalid" };
    const result = await setAppointmentStatus(
      actor,
      appointmentId,
      status as AppointmentStatus,
      String(formData.get("startsAt") || "") || undefined,
    );
    if ("error" in result) return result;
  }
  await settle(patientPath(patientId, formData));
  return null;
}

export async function packageEditAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const patientId = String(formData.get("patientId") || "");
  const amount = majorToMinor(String(formData.get("amount") || ""));
  const sessions = Number(String(formData.get("sessions") || ""));
  if (amount === null) return { error: "invalid" };
  const result = await updatePatientPackage(actor, {
    patientId,
    patientPackageId: String(formData.get("patientPackageId") || ""),
    amountMinor: amount,
    totalSessions: sessions,
  });
  if ("error" in result) return result;
  await settle(patientPath(patientId, formData));
  return null;
}

export async function packageDeleteAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const patientId = String(formData.get("patientId") || "");
  const result = await deletePatientPackage(actor, patientId, String(formData.get("patientPackageId") || ""));
  if ("error" in result) return result;
  await settle(patientPath(patientId, formData));
  return null;
}

export async function sellPackageAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const patientId = String(formData.get("patientId") || "");
  const result = await sellPackage(actor, patientId, String(formData.get("packageId") || ""));
  if ("error" in result) return result;
  await settle(patientPath(patientId, formData));
  return null;
}

export async function paymentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const patientId = String(formData.get("patientId") || "");
  const amount = majorToMinor(String(formData.get("amount") || ""));
  const method = String(formData.get("method") || "");
  if (amount === null || (method !== "cash" && method !== "card" && method !== "transfer")) {
    return { error: "invalid" };
  }
  const result = await recordPayment(actor, {
    patientId,
    amountMinor: amount,
    method,
    note: String(formData.get("note") || ""),
    chargeId: String(formData.get("chargeId") || ""),
  });
  if ("error" in result) return result;
  await settle(patientPath(patientId, formData));
  return null;
}

export async function uploadPhotoAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const patientId = String(formData.get("patientId") || "");
  const patient = await accessPatient(actor, patientId);
  if (!patient) return { error: "not_found" };
  const kind = String(formData.get("kind") || "other");
  const kinds = ["id_document", "clinical", "treatment_plan", "other"] as const;
  if (!kinds.includes(kind as (typeof kinds)[number])) return { error: "invalid" };
  if (!canManageFrontDesk(actor) && kind !== "clinical" && kind !== "treatment_plan") {
    return { error: "forbidden" };
  }
  if (actor.role === "clinician" && kind !== "clinical" && kind !== "treatment_plan") {
    return { error: "forbidden" };
  }
  const file = formData.get("file");
  if (!(file instanceof File)) return { error: "missing" };
  const problem = inspectImage(file);
  if (problem) return { error: problem };
  const id = crypto.randomUUID();
  const stored = await storeImage(id, file);
  const db = await getDb();
  await db.insert(patientPhotos).values({
    id,
    patientId,
    storage: stored.storage,
    pathname: stored.pathname,
    contentType: stored.contentType,
    kind: kind as (typeof kinds)[number],
    caption: String(formData.get("caption") || "").trim(),
    uploadedBy: actor.userId,
  });
  await settle(patientPath(patientId, formData));
  return null;
}

export async function teethAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const patientId = String(formData.get("patientId") || "");
  const teeth = [];
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("tooth-")) continue;
    const toothFdi = Number(key.slice(6));
    const status = String(value);
    if (!TOOTH_STATUSES.includes(status as ToothStatus)) return { error: "invalid" };
    teeth.push({
      toothFdi,
      status: status as ToothStatus,
      note: String(formData.get(`note-${toothFdi}`) || ""),
    });
  }
  const result = await saveTeeth(actor, patientId, teeth);
  if ("error" in result) return result;
  await settle(patientPath(patientId, formData));
  return null;
}

export async function noteAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const patientId = String(formData.get("patientId") || "");
  const result = await addNote(actor, {
    patientId,
    body: String(formData.get("body") || ""),
    source: formData.get("source") === "voice" ? "voice" : "manual",
  });
  if ("error" in result) return result;
  await settle(patientPath(patientId, formData));
  return null;
}

export async function planAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const patientId = String(formData.get("patientId") || "");
  const result = await addPlanItem(actor, {
    patientId,
    // The treatment plan belongs to the dental record.
    departmentKind: "dental",
    serviceId: String(formData.get("serviceId") || ""),
    packageId: String(formData.get("packageId") || ""),
    toothFdi: String(formData.get("toothFdi") || ""),
    notes: String(formData.get("notes") || ""),
  });
  if ("error" in result) return result;
  await settle(patientPath(patientId, formData));
  return null;
}

/** Puts a treatment-plan line on the patient's bill. Package lines carry no amount: the package price applies. */
export async function priceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const patientId = String(formData.get("patientId") || "");
  const amount = majorToMinor(String(formData.get("amount") || ""));
  if (amount === null) return { error: "invalid" };
  const result = await setChargePrice(actor, {
    patientId,
    chargeId: String(formData.get("chargeId") || ""),
    amountMinor: amount,
  });
  if ("error" in result) return result;
  await settle(patientPath(patientId, formData));
  return null;
}

export async function planBillAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const patientId = String(formData.get("patientId") || "");
  const typed = formData.get("amount");
  const amount = typed === null ? null : majorToMinor(String(typed));
  if (typed !== null && amount === null) return { error: "invalid" };
  const result = await billPlanItem(actor, {
    patientId,
    itemId: String(formData.get("itemId") || ""),
    amountMinor: amount,
  });
  if ("error" in result) return result;
  await settle(patientPath(patientId, formData));
  return null;
}

export async function planUnbillAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const patientId = String(formData.get("patientId") || "");
  const result = await unbillPlanItem(actor, patientId, String(formData.get("itemId") || ""));
  if ("error" in result) return result;
  await settle(patientPath(patientId, formData));
  return null;
}

export async function planStatusAction(formData: FormData) {
  const actor = await getActor();
  const patientId = String(formData.get("patientId") || "");
  const status = String(formData.get("status") || "");
  if (status !== "planned" && status !== "done") {
    await settle(patientPath(patientId, formData), "invalid");
    return;
  }
  const result = await setPlanItemStatus(actor, patientId, String(formData.get("itemId") || ""), status);
  if ("error" in result) await settle(patientPath(patientId, formData), result.error);
  await settle(patientPath(patientId, formData));
}

export async function serviceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const kind = String(formData.get("departmentKind") || "") as DepartmentKind;
  const price = majorToMinor(String(formData.get("price") || ""));
  const duration = Number(formData.get("durationMinutes") || "");
  if ((kind !== "dental" && kind !== "aesthetic") || price === null || !Number.isInteger(duration)) {
    return { error: "invalid" };
  }
  const result = await saveService(actor, {
    id: String(formData.get("serviceId") || "") || undefined,
    name: String(formData.get("name") || ""),
    departmentKind: kind,
    durationMinutes: duration,
    priceMinor: price,
    active: formData.get("active") === "on",
  });
  if ("error" in result) return result;
  await settle("/catalog");
  return null;
}

export async function packageAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const price = majorToMinor(String(formData.get("price") || ""));
  const sessions = Number(formData.get("sessionCount") || "");
  if (price === null || !Number.isInteger(sessions)) return { error: "invalid" };
  const id = String(formData.get("packageId") || "") || undefined;
  const result = await savePackage(actor, {
    id,
    name: String(formData.get("name") || ""),
    serviceId: String(formData.get("serviceId") || ""),
    sessionCount: sessions,
    priceMinor: price,
    active: id ? formData.get("active") === "on" : true,
  });
  if ("error" in result) return result;
  await settle("/catalog");
  return null;
}

export async function deleteServiceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const result = await deleteService(actor, String(formData.get("serviceId") || ""));
  if ("error" in result) return result;
  await settle("/catalog");
  return null;
}

export async function deletePackageAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const result = await deletePackage(actor, String(formData.get("packageId") || ""));
  if ("error" in result) return result;
  await settle("/catalog");
  return null;
}

const JOB_DEPARTMENT = { dentist: "dental", aesthetician: "aesthetic" } as const;

export async function staffAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const job = String(formData.get("job") || "");
  if (
    job !== "owner" &&
    job !== "secretary" &&
    job !== "dentist" &&
    job !== "aesthetician" &&
    job !== "lab_coordinator"
  ) {
    return { error: "invalid" };
  }
  // An owner may also treat patients; the form sends that as `worksAs`.
  const clinical = job === "owner" ? String(formData.get("worksAs") || "") : job;
  const departmentKind = clinical === "dentist" || clinical === "aesthetician" ? JOB_DEPARTMENT[clinical] : "";
  const input: StaffInput = {
    name: String(formData.get("name") || ""),
    email: String(formData.get("email") || ""),
    role: job === "owner" || job === "secretary" || job === "lab_coordinator" ? job : "clinician",
    clinicIds: formData.getAll("clinicId").map(String),
    departmentKind,
    treatsBoth: Boolean(departmentKind) && formData.get("treatsBoth") === "on",
    displayTitle: String(formData.get("displayTitle") || ""),
    color: String(formData.get("color") || ""),
    seesMoney: formData.get("seesMoney") === "on",
    seesRevenue: formData.get("seesRevenue") === "on",
  };
  const membershipId = String(formData.get("membershipId") || "");
  const result = membershipId ? await updateStaff(actor, membershipId, input) : await addStaff(actor, input);
  if ("error" in result) return result;
  await settle("/staff");
  return null;
}

export async function roomAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const kind = String(formData.get("departmentKind") || "");
  if (kind !== "dental" && kind !== "aesthetic") return { error: "wrong_department" };
  const result = await addRoom(actor, {
    clinicId: String(formData.get("clinicId") || ""),
    name: String(formData.get("name") || ""),
    departmentKind: kind,
  });
  if ("error" in result) return result;
  await settle("/staff");
  return null;
}

export async function removeRoomAction(formData: FormData) {
  const actor = await getActor();
  const result = await removeRoom(actor, String(formData.get("roomId") || ""));
  if ("error" in result) await settle("/staff", result.error);
  await settle("/staff");
}

/** Room picker on an appointment card; an empty value clears the room. */
export async function appointmentRoomAction(formData: FormData) {
  const actor = await getActor();
  const back = String(formData.get("returnTo") || "/calendar");
  const result = await setAppointmentRoom(
    actor,
    String(formData.get("appointmentId") || ""),
    String(formData.get("roomId") || ""),
  );
  if ("error" in result) await settle(back, result.error);
  await settle(back);
}

export async function renameClinicAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  const result = await renameClinic(
    actor,
    String(formData.get("clinicId") || ""),
    String(formData.get("name") || ""),
  );
  if ("error" in result) return result;
  await settle("/staff");
  return null;
}

/** The owner sets or removes the organization's logo, shown across the whole app. */
export async function orgLogoAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await getActor();
  if (actor.role !== "owner") return { error: "forbidden" };
  const db = await getDb();
  if (formData.get("remove")) {
    // An empty string keeps the seed from putting the default logo back.
    await db
      .update(organizations)
      .set({ logoUrl: "", logoStorage: null, logoPathname: null, logoContentType: null })
      .where(eq(organizations.id, actor.organizationId));
    await settle("/staff");
    return null;
  }
  const file = formData.get("file");
  if (!(file instanceof File)) return { error: "missing" };
  const problem = inspectImage(file);
  if (problem) return { error: problem };
  const id = crypto.randomUUID();
  const stored = await storeImage(id, file, "logos");
  await db
    .update(organizations)
    .set({
      logoUrl: `/api/org-logo?v=${id}`,
      logoStorage: stored.storage,
      logoPathname: stored.pathname,
      logoContentType: stored.contentType,
    })
    .where(eq(organizations.id, actor.organizationId));
  await settle("/staff");
  return null;
}
