export const errorCodes = [
  "forbidden",
  "overlap",
  "missing",
  "invalid",
  "package_empty",
  "phone_taken",
  "email_taken",
  "not_found",
  "no_clinic",
  "file_type",
  "file_size",
  "date_required",
  "wrong_department",
  "room_busy",
  "keep_owner",
  "voice_not_ready",
  "voice_failed",
  "voice_empty",
  "voice_too_long",
  "voice_mic_blocked",
  "voice_unsupported",
  "plan_billed",
  "plan_paid",
  "over_amount",
  "under_paid",
  "visit_paid",
  "package_used",
  "package_sessions",
  "in_use",
  "patient_busy",
] as const;

export type ErrorCode = (typeof errorCodes)[number];
export type ActionState = { error: ErrorCode } | null;

export function fail(error: ErrorCode): { error: ErrorCode } {
  return { error };
}
