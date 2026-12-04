import { bookForPhone, bookingAnswer, refuseWithoutKey } from "@/server/booking-api";
import { readBody } from "@/server/lab-http";

/**
 * For the booking assistant: books a treatment for a phone number. The body is
 * JSON with `branchId`, `serviceId`, `date`, `time`, `phone`, and `name` for
 * a number that has no patient file yet.
 */
export async function POST(request: Request) {
  const refused = refuseWithoutKey(request);
  if (refused) return refused;
  const body = await readBody(request);
  if (!body) return bookingAnswer({ error: "invalid" });
  return bookingAnswer(
    await bookForPhone({
      branchId: body.branchId ?? "",
      serviceId: body.serviceId ?? "",
      date: body.date ?? "",
      time: body.time ?? "",
      phone: body.phone ?? "",
      name: body.name ?? "",
    }),
    true,
  );
}
