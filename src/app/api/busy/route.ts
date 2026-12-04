import { getActor } from "@/lib/auth";
import { canManageFrontDesk } from "@/lib/permissions";
import { formatTime, isDay, todayInZone } from "@/lib/time";
import { listBusy } from "@/server/appointments";

/**
 * Who is taken, and when, on one day. The booking form turns this into the
 * times that can still be booked. `notBefore` rules out times already gone.
 */
export async function GET(request: Request) {
  const actor = await getActor();
  if (!canManageFrontDesk(actor)) return Response.json({ error: "forbidden" }, { status: 403 });
  const day = new URL(request.url).searchParams.get("day") ?? "";
  const busy = isDay(day) ? await listBusy(actor, day) : null;
  if (!busy) return Response.json({ error: "invalid" }, { status: 400 });
  const zone = actor.activeClinic.timezone;
  const today = todayInZone(zone);
  const clock = formatTime(new Date(), zone);
  const now = Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
  const notBefore = day < today ? 24 * 60 : day === today ? now : 0;
  return Response.json({ busy, notBefore }, { headers: { "Cache-Control": "private, no-store" } });
}
