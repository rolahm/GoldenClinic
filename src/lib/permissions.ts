export type Role = "owner" | "secretary" | "clinician" | "lab_coordinator";
export type DepartmentKind = "dental" | "aesthetic";

/** What staff see as someone's role. */
export type Job = "owner" | "secretary" | "dentist" | "aesthetician" | "lab_coordinator";

/** The part of a signed-in person that decides what they may do. */
export type Access = {
  role: Role;
  /** Departments this person treats patients in; empty for desk-only staff. */
  treats: DepartmentKind[];
  seesMoney: boolean;
  seesRevenue: boolean;
};

export function departmentsTreated(main: DepartmentKind | null, treatsBoth: boolean): DepartmentKind[] {
  if (!main) return [];
  return treatsBoth ? ["dental", "aesthetic"] : [main];
}

/** Balances, payments, the unpaid list and selling packages. */
export function canSeeMoney(access: Access) {
  return access.role === "owner" || access.seesMoney;
}

export function canSeeRevenue(access: Access) {
  return access.role === "owner" || access.seesRevenue;
}

export function canManageCatalog(access: Access) {
  return access.role === "owner";
}

export function canManageStaff(access: Access) {
  return access.role === "owner";
}

/** The diary and the patient files. A lab coordinator works only with lab orders. */
export function canSeeClinic(access: Access) {
  return access.role !== "lab_coordinator";
}

export function canManageFrontDesk(access: Access) {
  return access.role === "owner" || access.role === "secretary";
}

export function canEditClinical(access: Access, kind: DepartmentKind) {
  return access.role === "owner" || access.treats.includes(kind);
}

/**
 * The clinical record (tooth chart, treatment plan, clinical notes) is the
 * dentist's. The front desk reads it, because plan lines are what gets billed.
 */
export function canSeeClinicalRecord(access: Access) {
  return access.role === "owner" || access.role === "secretary" || access.treats.includes("dental");
}

export function canEditOdontogram(access: Access) {
  return access.role === "owner" || access.treats.includes("dental");
}

/** Owners who treat patients keep the owner role; `works` says what they treat. */
export function jobOf(role: Role, main: DepartmentKind | null): { job: Job; works: Job | null } {
  const clinical: Job | null = main === "dental" ? "dentist" : main === "aesthetic" ? "aesthetician" : null;
  if (role === "owner") return { job: "owner", works: clinical };
  if (role === "secretary" || role === "lab_coordinator") return { job: role, works: null };
  return { job: clinical ?? "dentist", works: null };
}
