import { bookingAnswer, patientByPhone, refuseWithoutKey } from "@/server/booking-api";

/** For the booking assistant: whether `?phone=…` already has a patient file, and its name. */
export async function GET(request: Request) {
  const refused = refuseWithoutKey(request);
  if (refused) return refused;
  return bookingAnswer(await patientByPhone(new URL(request.url).searchParams.get("phone") ?? ""));
}
