import "server-only";

import { mkdir } from "node:fs/promises";
import path from "path";
import { PGlite } from "@electric-sql/pglite";
import { Pool } from "@neondatabase/serverless";
import { sql } from "drizzle-orm";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { migrate as migrateNeon } from "drizzle-orm/neon-serverless/migrator";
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
    // A pooled connection rather than one HTTP call per query: changing a visit and its
    // charge has to happen in one transaction, which the HTTP driver cannot do.
    const pool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 20_000 });
    pool.on("error", (error: Error) => console.error("Database connection dropped:", error));
    const db = drizzleNeon(pool, { schema });
    // Several instances can start at the same moment. One prepares the database
    // while the others wait on this lock, and then find the work already done.
    await db.transaction(async (guard) => {
      await guard.execute(sql`select pg_advisory_xact_lock(${SETUP_LOCK})`);
      await migrateNeon(db, { migrationsFolder: folder });
      await seed(db as unknown as AppDatabase);
      await seedExamples(db as unknown as AppDatabase, process.env.SEED_DEMO === "1");
    });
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

/** Any fixed number: it only has to be the same in every instance. */
const SETUP_LOCK = 4651001;

/**
 * Example staff for the dev login, and with `everything` example patients,
 * appointments and lab orders too. A deployed site gets them only when
 * SEED_DEMO=1 is set on purpose. Never blocks startup.
 */
async function seedExamples(db: AppDatabase, everything: boolean) {
  if (process.env.NODE_ENV === "production" && process.env.SEED_DEMO !== "1") return;
  try {
    await seedDevAccounts(db);
    if (everything) await seedDemoData(db);
    await seedLabDemo(db, everything);
  } catch (error) {
    console.warn("Example data was not added:", error);
  }
}
