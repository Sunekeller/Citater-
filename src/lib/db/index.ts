import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import * as schema from "./schema";
import { dataDir, dbPath, photosDir, tmpDir } from "../config";

export type DB = BetterSQLite3Database<typeof schema>;
type Conn = { db: DB; sqlite: Database.Database; file: string };

// Én forbindelse pr. proces (overlever hot reload i dev via globalThis).
const g = globalThis as unknown as { __guldkornDb?: Conn };

function migrationsFolder(): string {
  return path.join(process.cwd(), "drizzle");
}

export function getDb(): DB {
  const file = dbPath();
  if (g.__guldkornDb && g.__guldkornDb.file === file) return g.__guldkornDb.db;
  if (g.__guldkornDb) g.__guldkornDb.sqlite.close();

  fs.mkdirSync(dataDir(), { recursive: true });
  fs.mkdirSync(photosDir(), { recursive: true });
  fs.mkdirSync(tmpDir(), { recursive: true });

  const sqlite = new Database(file);
  // Bevidst uden WAL: så er databasen altid én fil, der er nem at kopiere.
  sqlite.pragma("journal_mode = DELETE");
  sqlite.pragma("synchronous = FULL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");

  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: migrationsFolder() });
  g.__guldkornDb = { db, sqlite, file };
  return db;
}

export function getSqlite(): Database.Database {
  getDb();
  return g.__guldkornDb!.sqlite;
}

export function closeDb(): void {
  if (g.__guldkornDb) {
    g.__guldkornDb.sqlite.close();
    g.__guldkornDb = undefined;
  }
}

export { schema };
