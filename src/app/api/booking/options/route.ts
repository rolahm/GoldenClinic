import { bookingAnswer, bookingOptions, refuseWithoutKey } from "@/server/booking-api";

/** For the booking assistant: the branches and the treatments it can offer in each. */
export async function GET(request: Request) {
  return refuseWithoutKey(request) ?? bookingAnswer(await bookingOptions());
}
