/** Window event that opens the price sheet of a patient file; its `detail` is the charge to change. */
export const PRICE_EVENT = "gc:price";

export function minorToMajor(minor: number) {
  return minor / 100;
}

export function majorToMinor(input: string) {
  const normalized = input.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, fraction = ""] = normalized.split(".");
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(minor) || minor < 0) return null;
  return minor;
}

export function formatMoney(minor: number, currency: string, locale: string) {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
  }).format(minor / 100);
}

export function balanceMinor(charges: number, payments: number) {
  return charges - payments;
}

export function sessionsRemaining(total: number, arrived: number) {
  return Math.max(0, total - arrived);
}
