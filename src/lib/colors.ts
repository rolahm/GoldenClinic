/**
 * Calendar colors for the people who treat patients. `solid` is for bars, dots
 * and text; `soft` is the matching background that dark text stays readable on.
 */
export const STAFF_COLORS = {
  teal: { solid: "#0f766e", soft: "#d8efec" },
  violet: { solid: "#6a48c2", soft: "#e9e2fa" },
  rose: { solid: "#bc3868", soft: "#fbe1ea" },
  amber: { solid: "#a8610c", soft: "#fbebcf" },
  sky: { solid: "#1c68ab", soft: "#dcecfa" },
  green: { solid: "#3b7629", soft: "#e1f1d9" },
  coral: { solid: "#bd4b28", soft: "#fbe3da" },
  slate: { solid: "#4b5a6b", soft: "#e4e8ee" },
} as const;

export type StaffColor = keyof typeof STAFF_COLORS;

export const STAFF_COLOR_KEYS = Object.keys(STAFF_COLORS) as StaffColor[];

export function isStaffColor(value: unknown): value is StaffColor {
  return typeof value === "string" && value in STAFF_COLORS;
}

/** The saved color, or a stable pick from the palette for someone who has none yet. */
export function staffColorKey(color: string | null | undefined, seed: string): StaffColor {
  if (isStaffColor(color)) return color;
  let sum = 0;
  for (const char of seed) sum = (sum + char.charCodeAt(0)) % 9973;
  return STAFF_COLOR_KEYS[sum % STAFF_COLOR_KEYS.length];
}

export function staffColor(color: string | null | undefined, seed: string) {
  return STAFF_COLORS[staffColorKey(color, seed)];
}

/** First palette color nobody uses yet; wraps around once all are taken. */
export function nextStaffColor(used: (string | null)[]): StaffColor {
  return STAFF_COLOR_KEYS.find((key) => !used.includes(key)) ?? STAFF_COLOR_KEYS[used.length % STAFF_COLOR_KEYS.length];
}
