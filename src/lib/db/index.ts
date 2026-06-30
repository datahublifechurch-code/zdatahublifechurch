import Database from "better-sqlite3";
import { SCHEMA_SQL } from "./schema";

/**
 * Singleton SQLite connection (server-side only).
 *
 * The DB file lives at the project root (gitignored). On first connect the
 * full schema is applied idempotently. This module is imported only by server
 * code (route handlers, server components, scripts) — never by client bundles,
 * because `better-sqlite3` is a native Node addon (excluded in next.config.ts).
 */

const DB_PATH = process.env.DATABASE_URL || "church.db";
const DATA_DIR = process.env.CHURCH_DATA_DIR || "./public/static";

declare global {
  var __churchDb: Database.Database | undefined;
}

function createDb(): Database.Database {
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("synchronous = NORMAL");
  db.exec(SCHEMA_SQL);
  return db;
}

/**
 * Get the shared DB connection. Cached on globalThis so HMR in dev doesn't
 * open hundreds of handles.
 */
export function getDb(): Database.Database {
  if (!globalThis.__churchDb) {
    globalThis.__churchDb = createDb();
  }
  return globalThis.__churchDb;
}

export { DATA_DIR };
