import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { waMessages } from "@/db/schema";

/** Development only: the last WhatsApp sends, so a failed one shows its reason. */
export async function GET() {
  if (process.env.NODE_ENV === "production") return new Response(null, { status: 404 });
  const db = await getDb();
  const rows = await db.select().from(waMessages).orderBy(desc(waMessages.createdAt)).limit(10);
  return Response.json(rows.map((row) => ({
    template: row.template,
    to: row.toPhone.slice(0, 5) + "…",
    status: row.status,
    error: row.error,
    at: row.createdAt,
  })));
}
