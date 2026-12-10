import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { organizations } from "@/db/schema";
import { getActor } from "@/lib/auth";
import { readStoredImage } from "@/lib/photos";

/** The signed-in member's own organization logo. */
export async function GET() {
  const actor = await getActor();
  const db = await getDb();
  const rows = await db
    .select()
    .from(organizations)
    .where(eq(organizations.id, actor.organizationId))
    .limit(1);
  const org = rows[0];
  if (!org?.logoStorage || !org.logoPathname || !org.logoContentType) {
    return new Response(null, { status: 404 });
  }
  const file = await readStoredImage(org.logoStorage, org.logoPathname, org.logoContentType);
  if (!file) return new Response(null, { status: 404 });
  const headers = { "Content-Type": file.contentType, "Cache-Control": "private, max-age=3600" };
  if ("bytes" in file) return new Response(file.bytes, { headers });
  return new Response(file.stream, { headers });
}
