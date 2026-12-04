import { availability, bookingAnswer, refuseWithoutKey } from "@/server/booking-api";

/**
 * For the booking assistant: free start times for a treatment in a branch.
 * `?branchId=…&serviceId=…&date=YYYY-MM-DD`, and `days` (1 to 7) to look at several days at once.
 */
export async function GET(request: Request) {
  const refused = refuseWithoutKey(request);
  if (refused) return refused;
  const query = new URL(request.url).searchParams;
  return bookingAnswer(
    await availability({
      branchId: query.get("branchId") ?? "",
      serviceId: query.get("serviceId") ?? "",
      date: query.get("date") ?? "",
      days: Number(query.get("days") ?? "1"),
    }),
  );
}
