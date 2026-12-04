/** Window event that opens the treatment-plan sheet of a patient file; its `detail` is the tooth to plan for. */
export const PLAN_EVENT = "gc:plan";

export const FDI_UPPER = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
export const FDI_LOWER = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];

export const TOOTH_STATUSES = [
  "sound",
  "caries",
  "filling",
  "crown",
  "missing",
  "implant",
  "root_canal",
  "extraction_planned",
] as const;

export type ToothStatus = (typeof TOOTH_STATUSES)[number];

export function isFdiTooth(value: number) {
  return FDI_UPPER.includes(value) || FDI_LOWER.includes(value);
}
