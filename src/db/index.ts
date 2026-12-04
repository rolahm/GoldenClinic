import "server-only";

import { mkdir } from "node:fs/promises";
import path from "path";
import { PGlite } from "@electric-sql/pglite";
import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import { migrate as migrateNeon } from "drizzle-orm/neon-http/migrator";
import { drizzle as drizzlePglite, type PgliteDatabase } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import * as schema from "./schema";
import { seedDemoData, seedDevAccounts, seedLabDemo } from "./demo";
import { seed } from "./seed";

export type AppDatabase = PgliteDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  ready?: Promise<AppDatabase>;
};

export function getDb() {
  if (!globalForDb.ready) {
    globalForDb.ready = openDb().catch((error: unknown) => {
      globalForDb.ready = undefined;
      throw error;
    });
  }
  return globalForDb.ready;
}

async function openDb(): Promise<AppDatabase> {
  const folder = path.join(process.cwd(), "drizzle");
  const url = process.env.DATABASE_URL;
  if (url) {
    const db = drizzleNeon(neon(url), { schema });
    await migrateNeon(db, { migrationsFolder: folder });
    await seed(db as unknown as AppDatabase);
    await seedExamples(db as unknown as AppDatabase, false);
    return db as unknown as AppDatabase;
  }

  const dataDir = path.join(process.cwd(), "data", "pglite");
  await mkdir(dataDir, { recursive: true });
  const client = new PGlite(dataDir);
  const db = drizzlePglite(client, { schema });
  await migratePglite(db, { migrationsFolder: folder });
  await seed(db);
  await seedExamples(db, true);
  return db;
}

/**
 * Example staff for the dev login, and on the local database example patients
 * and appointments too. Never runs in production, and never blocks startup.
 */
async function seedExamples(db: AppDatabase, local: boolean) {
  if (process.env.NODE_ENV === "production") return;
  try {
    await seedDevAccounts(db);
    if (local) await seedDemoData(db);
    await seedLabDemo(db, local);
  } catch (error) {
    console.warn("Example data was not added:", error);
  }
}
