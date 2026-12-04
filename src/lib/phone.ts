/**
 * A phone number as its digits in the local form, so that `052-555 0101`,
 * `0525550101` and `+972525550101` (the form WhatsApp sends) compare equal.
 * Empty when the value cannot be a phone number.
 */
export function phoneKey(value: string) {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("972")) {
    const rest = digits.slice(3);
    digits = rest.startsWith("0") ? rest : `0${rest}`;
  }
  return digits.length >= 9 && digits.length <= 15 ? digits : "";
}
